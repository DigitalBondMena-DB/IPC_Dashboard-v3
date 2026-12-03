import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { NotificationsService } from './notifications.service';

export type NotificationChannelMessage =
  | { type: 'WHO_IS_LEADER'; tabId: string }
  | { type: 'LEADER_HEARTBEAT'; tabId: string; timestamp: number }
  | { type: 'ELECTION_CANDIDATE'; tabId: string; timestamp: number }
  | { type: 'LEADER_STEP_DOWN'; tabId: string }
  | { type: 'UNREAD_COUNT_UPDATE'; tabId: string; unreadCount: number };

const CHANNEL_NAME = 'ipc_notifications_channel';
const POLLING_INTERVAL_MS = 10_000;
const HEARTBEAT_INTERVAL_MS = 3_000;
const LEADER_TIMEOUT_MS = 8_000;
const DISCOVERY_TIMEOUT_MS = 300;
const ELECTION_CONFIRM_MS = 200;

@Injectable({
  providedIn: 'root',
})
export class NotificationSyncService implements OnDestroy {
  private notificationsService = inject(NotificationsService);

  readonly isLeader = signal<boolean>(false);
  readonly unreadCount = signal<number>(0);

  private readonly tabId = this.generateTabId();
  private channel: BroadcastChannel | null = null;
  private isStarted = false;
  private isElecting = false;
  private currentLeaderId: string | null = null;
  private hasFetchedUnreadCount = false;

  private pollingTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private leaderTimeoutTimer: number | null = null;
  private discoveryTimer: number | null = null;
  private electionConfirmTimer: number | null = null;
  private pollSubscription: Subscription | null = null;

  private readonly handleUnload = (): void => {
    this.stop();
  };

  start(): void {
    if (this.isStarted || typeof window === 'undefined') {
      return;
    }

    this.isStarted = true;

    if (typeof BroadcastChannel === 'undefined') {
      // Fallback to local polling when BroadcastChannel is unavailable
      this.becomeLeader();
      return;
    }

    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (event: MessageEvent<NotificationChannelMessage>) => {
      this.handleMessage(event.data);
    };

    window.addEventListener('beforeunload', this.handleUnload);
    window.addEventListener('pagehide', this.handleUnload);

    this.discoverLeader();
  }

  stop(): void {
    if (!this.isStarted) {
      return;
    }

    const wasLeader = this.isLeader();

    this.isStarted = false;
    this.isElecting = false;
    this.currentLeaderId = null;
    this.isLeader.set(false);

    if (wasLeader) {
      this.postMessage({ type: 'LEADER_STEP_DOWN', tabId: this.tabId });
    }

    this.stopPolling();
    this.stopHeartbeat();
    this.clearLeaderTimeout();
    this.clearElectionTimers();

    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.handleUnload);
      window.removeEventListener('pagehide', this.handleUnload);
    }

    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private discoverLeader(): void {
    this.currentLeaderId = null;
    this.clearElectionTimers();
    this.discoveryTimer = window.setTimeout(() => {
      this.discoveryTimer = null;
      if (!this.currentLeaderId && this.isStarted && !this.isLeader()) {
        this.startElection();
      }
    }, DISCOVERY_TIMEOUT_MS);

    this.postMessage({ type: 'WHO_IS_LEADER', tabId: this.tabId });
  }

  private startElection(): void {
    if (!this.isStarted || this.isLeader() || this.isElecting) {
      return;
    }

    this.isElecting = true;
    this.clearElectionTimers();
    this.postMessage({
      type: 'ELECTION_CANDIDATE',
      tabId: this.tabId,
      timestamp: Date.now(),
    });

    this.electionConfirmTimer = window.setTimeout(() => {
      this.electionConfirmTimer = null;
      if (this.isStarted && this.isElecting && !this.currentLeaderId) {
        this.becomeLeader();
      }
    }, ELECTION_CONFIRM_MS);
  }

  private becomeLeader(): void {
    this.isElecting = false;
    this.clearElectionTimers();
    this.clearLeaderTimeout();

    this.isLeader.set(true);
    this.currentLeaderId = this.tabId;

    this.postMessage({
      type: 'LEADER_HEARTBEAT',
      tabId: this.tabId,
      timestamp: Date.now(),
    });

    this.startHeartbeat();
    this.startPolling();
  }

  private stepDownAsLeader(newLeaderId: string): void {
    this.isLeader.set(false);
    this.isElecting = false;
    this.currentLeaderId = newLeaderId;

    this.stopPolling();
    this.stopHeartbeat();
    this.clearElectionTimers();
    this.resetLeaderTimeout();
  }

  private handleMessage(msg: NotificationChannelMessage | undefined): void {
    if (!this.isStarted || !msg || msg.tabId === this.tabId) {
      return;
    }

    switch (msg.type) {
      case 'WHO_IS_LEADER':
        if (this.isLeader()) {
          this.postMessage({
            type: 'LEADER_HEARTBEAT',
            tabId: this.tabId,
            timestamp: Date.now(),
          });
          if (this.hasFetchedUnreadCount) {
            this.postMessage({
              type: 'UNREAD_COUNT_UPDATE',
              tabId: this.tabId,
              unreadCount: this.unreadCount(),
            });
          }
        }
        break;

      case 'LEADER_HEARTBEAT':
        if (this.isLeader()) {
          // Resolve split-brain deterministically: lowest tabId remains leader
          if (msg.tabId < this.tabId) {
            this.stepDownAsLeader(msg.tabId);
          } else {
            this.postMessage({
              type: 'LEADER_HEARTBEAT',
              tabId: this.tabId,
              timestamp: Date.now(),
            });
          }
        } else {
          this.isElecting = false;
          this.clearElectionTimers();
          this.currentLeaderId = msg.tabId;
          this.resetLeaderTimeout();
        }
        break;

      case 'ELECTION_CANDIDATE':
        if (this.isLeader()) {
          this.postMessage({
            type: 'LEADER_HEARTBEAT',
            tabId: this.tabId,
            timestamp: Date.now(),
          });
        } else if (this.isElecting && msg.tabId < this.tabId) {
          // Yield to candidate with lower tabId
          this.isElecting = false;
          this.clearElectionTimers();
          this.resetLeaderTimeout();
        }
        break;

      case 'LEADER_STEP_DOWN':
        if (!this.isLeader() && (this.currentLeaderId === msg.tabId || this.currentLeaderId === null)) {
          this.currentLeaderId = null;
          this.clearLeaderTimeout();
          this.startElection();
        }
        break;

      case 'UNREAD_COUNT_UPDATE':
        if (!this.isLeader()) {
          this.unreadCount.set(msg.unreadCount);
        }
        break;
    }
  }

  private startPolling(): void {
    if (this.pollingTimer !== null) {
      return;
    }

    this.fetchUnreadCount();
    this.pollingTimer = window.setInterval(() => {
      this.fetchUnreadCount();
    }, POLLING_INTERVAL_MS);
  }

  private stopPolling(): void {
    if (this.pollingTimer !== null) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
    if (this.pollSubscription) {
      this.pollSubscription.unsubscribe();
      this.pollSubscription = null;
    }
  }

  private fetchUnreadCount(): void {
    this.pollSubscription?.unsubscribe();
    this.pollSubscription = this.notificationsService.getUnreadCount().subscribe({
      next: (response) => {
        const count = response.data.unread_count;
        this.hasFetchedUnreadCount = true;
        this.unreadCount.set(count);
        if (this.isLeader()) {
          this.postMessage({
            type: 'UNREAD_COUNT_UPDATE',
            tabId: this.tabId,
            unreadCount: count,
          });
        }
      },
      error: (error) => {
        console.error('Failed to load unread count:', error);
      },
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.isLeader()) {
        this.postMessage({
          type: 'LEADER_HEARTBEAT',
          tabId: this.tabId,
          timestamp: Date.now(),
        });
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private resetLeaderTimeout(): void {
    this.clearLeaderTimeout();
    this.leaderTimeoutTimer = window.setTimeout(() => {
      this.leaderTimeoutTimer = null;
      if (this.isStarted && !this.isLeader()) {
        this.currentLeaderId = null;
        this.startElection();
      }
    }, LEADER_TIMEOUT_MS);
  }

  private clearLeaderTimeout(): void {
    if (this.leaderTimeoutTimer !== null) {
      clearTimeout(this.leaderTimeoutTimer);
      this.leaderTimeoutTimer = null;
    }
  }

  private clearElectionTimers(): void {
    if (this.discoveryTimer !== null) {
      clearTimeout(this.discoveryTimer);
      this.discoveryTimer = null;
    }
    if (this.electionConfirmTimer !== null) {
      clearTimeout(this.electionConfirmTimer);
      this.electionConfirmTimer = null;
    }
  }

  private postMessage(message: NotificationChannelMessage): void {
    this.channel?.postMessage(message);
  }

  private generateTabId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
