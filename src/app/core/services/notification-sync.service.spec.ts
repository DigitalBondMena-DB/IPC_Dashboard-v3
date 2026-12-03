import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { NotificationSyncService } from './notification-sync.service';
import { NotificationsService } from './notifications.service';

class MockBroadcastChannel {
  static channels = new Map<string, Set<MockBroadcastChannel>>();

  onmessage: ((event: MessageEvent) => void) | null = null;
  private closed = false;

  constructor(public readonly name: string) {
    const group = MockBroadcastChannel.channels.get(name) ?? new Set<MockBroadcastChannel>();
    group.add(this);
    MockBroadcastChannel.channels.set(name, group);
  }

  postMessage(data: unknown): void {
    if (this.closed) {
      return;
    }
    const group = MockBroadcastChannel.channels.get(this.name);
    if (!group) {
      return;
    }
    for (const peer of group) {
      if (peer !== this && !peer['closed'] && peer.onmessage) {
        peer.onmessage(new MessageEvent('message', { data }));
      }
    }
  }

  close(): void {
    this.closed = true;
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }

  static reset(): void {
    for (const group of MockBroadcastChannel.channels.values()) {
      group.clear();
    }
    MockBroadcastChannel.channels.clear();
  }
}

describe('NotificationSyncService', () => {
  let notificationsServiceSpy: jasmine.SpyObj<NotificationsService>;
  let originalBroadcastChannel: typeof BroadcastChannel;
  let originalRandomUUID: (() => `${string}-${string}-${string}-${string}-${string}`) | undefined;
  let uuidCounter = 0;

  function createServiceInstance(): NotificationSyncService {
    const injector = TestBed.inject(EnvironmentInjector);
    return runInInjectionContext(injector, () => new NotificationSyncService());
  }

  beforeEach(() => {
    jasmine.clock().install();
    MockBroadcastChannel.reset();
    uuidCounter = 0;

    originalBroadcastChannel = window.BroadcastChannel;
    (window as unknown as { BroadcastChannel: typeof MockBroadcastChannel }).BroadcastChannel =
      MockBroadcastChannel;

    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      originalRandomUUID = crypto.randomUUID.bind(crypto);
      spyOn(crypto, 'randomUUID').and.callFake(() => {
        uuidCounter += 1;
        return `00000000-0000-0000-0000-00000000000${uuidCounter}` as `${string}-${string}-${string}-${string}-${string}`;
      });
    }

    notificationsServiceSpy = jasmine.createSpyObj<NotificationsService>('NotificationsService', [
      'getUnreadCount',
    ]);
    notificationsServiceSpy.getUnreadCount.and.returnValue(of({ data: { unread_count: 5 } }));

    TestBed.configureTestingModule({
      providers: [{ provide: NotificationsService, useValue: notificationsServiceSpy }],
    });
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    MockBroadcastChannel.reset();
    (window as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel =
      originalBroadcastChannel;
    if (originalRandomUUID && typeof crypto !== 'undefined') {
      // jasmine spyOn automatically restores after each test
    }
  });

  it('should elect single tab as leader and poll unread count', () => {
    const tabA = createServiceInstance();
    tabA.start();

    expect(tabA.isLeader()).toBeFalse();

    // Discovery (300ms) + Election confirmation (200ms)
    jasmine.clock().tick(500);

    expect(tabA.isLeader()).toBeTrue();
    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(1);
    expect(tabA.unreadCount()).toBe(5);

    // Next polling interval at 10s
    notificationsServiceSpy.getUnreadCount.and.returnValue(of({ data: { unread_count: 7 } }));
    jasmine.clock().tick(10_000);

    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(tabA.unreadCount()).toBe(7);

    tabA.stop();
  });

  it('should keep second tab as follower and sync unread count from leader', () => {
    const tabA = createServiceInstance();
    tabA.start();
    jasmine.clock().tick(500);

    expect(tabA.isLeader()).toBeTrue();
    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(1);

    const tabB = createServiceInstance();
    tabB.start();
    jasmine.clock().tick(500);

    expect(tabB.isLeader()).toBeFalse();
    expect(tabB.unreadCount()).toBe(5);
    // Only leader should have polled
    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(1);

    notificationsServiceSpy.getUnreadCount.and.returnValue(of({ data: { unread_count: 9 } }));
    jasmine.clock().tick(10_000);

    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(tabA.unreadCount()).toBe(9);
    expect(tabB.unreadCount()).toBe(9);

    tabB.stop();
    tabA.stop();
  });

  it('should promote follower immediately when leader steps down gracefully', () => {
    const tabA = createServiceInstance();
    tabA.start();
    jasmine.clock().tick(500);

    const tabB = createServiceInstance();
    tabB.start();
    jasmine.clock().tick(500);

    expect(tabA.isLeader()).toBeTrue();
    expect(tabB.isLeader()).toBeFalse();

    // Leader closes gracefully
    tabA.stop();
    // Election confirmation (200ms)
    jasmine.clock().tick(200);

    expect(tabB.isLeader()).toBeTrue();
    expect(notificationsServiceSpy.getUnreadCount).toHaveBeenCalledTimes(2);

    tabB.stop();
  });

  it('should failover to follower if leader crashes and stops sending heartbeats', () => {
    const tabA = createServiceInstance();
    tabA.start();
    jasmine.clock().tick(500);

    const tabB = createServiceInstance();
    tabB.start();
    jasmine.clock().tick(500);

    expect(tabA.isLeader()).toBeTrue();
    expect(tabB.isLeader()).toBeFalse();

    // Simulate tabA crash without calling stop() (freeze timers & close channel on tabA)
    (tabA as unknown as { stopHeartbeat: () => void }).stopHeartbeat();
    (tabA as unknown as { stopPolling: () => void }).stopPolling();
    (tabA as unknown as { channel: MockBroadcastChannel | null }).channel?.close();

    // Leader timeout (8000ms) + election confirm (200ms)
    jasmine.clock().tick(8_200);

    expect(tabB.isLeader()).toBeTrue();

    tabB.stop();
    tabA.stop();
  });
});
