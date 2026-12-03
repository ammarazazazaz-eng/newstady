import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { wsUrl } from '../lib/runtimeConfig';

export interface WsRoomTimer {
  mode: 'focus' | 'shortBreak' | 'longBreak' | 'custom';
  durationSec: number;
  remainingSec: number;
  running: boolean;
  startedAtMs: number;
}

export interface WsPeer {
  uid: string;
  username: string;
  avatarUrl: string;
}

export interface IncomingCallInvite {
  fromUid: string;
  fromName: string;
  fromAvatar: string;
  callType: 'audio' | 'video';
}

type WsListener = (msg: Record<string, unknown>) => void;

interface RealtimeContextValue {
  wsConnected: boolean;
  isBrowserOnline: boolean;
  onlineUids: Set<string>;
  sendWs: (payload: Record<string, unknown>) => void;
  subscribeWs: (listener: WsListener) => () => void;
  incomingCall: IncomingCallInvite | null;
  clearIncomingCall: () => void;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, getIdToken } = useAuth();
  const wsRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef<Set<WsListener>>(new Set());
  const [wsConnected, setWsConnected] = useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [onlineUids, setOnlineUids] = useState<Set<string>>(() => new Set());
  const [incomingCall, setIncomingCall] = useState<IncomingCallInvite | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setOnlineUids(new Set());
      return;
    }

    const isStaticGithubPages =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io') &&
      !(import.meta.env.VITE_API_BASE_URL || '').trim();

    if (isStaticGithubPages) {
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = async () => {
      if (cancelled) return;
      const ws = new WebSocket(wsUrl('/ws'));
      wsRef.current = ws;

      ws.onopen = async () => {
        const token = await getIdToken();
        if (!token || ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            username: profile?.username || firebaseUser.displayName || 'Scholar',
            avatarUrl: profile?.avatarUrl || '',
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as Record<string, unknown>;
          if (data.type === 'auth:ok') {
            setWsConnected(true);
            if (Array.isArray(data.onlineUids)) {
              setOnlineUids(new Set(data.onlineUids.filter((u): u is string => typeof u === 'string')));
            }
          } else if (data.type === 'presence:update' && typeof data.uid === 'string') {
            setOnlineUids((prev) => {
              const next = new Set(prev);
              if (data.online) next.add(data.uid as string);
              else next.delete(data.uid as string);
              return next;
            });
          } else if (data.type === 'call:invite') {
            setIncomingCall({
              fromUid: String(data.fromUid || ''),
              fromName: String(data.fromName || 'Student'),
              fromAvatar: String(data.fromAvatar || ''),
              callType: data.callType === 'audio' ? 'audio' : 'video',
            });
          } else if (data.type === 'call:end' || data.type === 'call:decline') {
            setIncomingCall(null);
          }
          for (const listener of listenersRef.current) {
            listener(data);
          }
        } catch {
          // ignore invalid JSON
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [firebaseUser?.uid]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const subscribeWs = (listener: WsListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  };

  return (
    <RealtimeContext.Provider
      value={{
        wsConnected,
        isBrowserOnline,
        onlineUids,
        sendWs,
        subscribeWs,
        incomingCall,
        clearIncomingCall: () => setIncomingCall(null),
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
