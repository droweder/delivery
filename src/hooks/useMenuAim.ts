import { useCallback, useEffect, useMemo, useRef, type MouseEvent, type RefObject } from 'react';
import {
  MENU_AIM_DWELL_MS,
  shouldDelayGroupSwitch,
  type Point,
  type Rect,
} from '../lib/menuAimGeometry';

const CURSOR_HISTORY_SIZE = 4;

type MousePointerEvent = Pick<MouseEvent<HTMLElement>, 'clientX' | 'clientY'>;
type MouseLeaveEvent = Pick<MouseEvent<HTMLElement>, 'clientX' | 'clientY' | 'relatedTarget'>;

type PendingTarget<T extends string> = { kind: 'group'; group: T } | { kind: 'close' } | null;

export interface UseMenuAimParams<T extends string> {
  activeGroup: T | null;
  onChangeGroup: (group: T | null) => void;
  flyoutRef: RefObject<HTMLElement | null>;
  dwellMs?: number;
}

function isPointInRect(point: Point, rect: Rect | null): boolean {
  if (!rect) return false;
  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}

export function useMenuAim<T extends string>({
  activeGroup,
  onChangeGroup,
  flyoutRef,
  dwellMs = MENU_AIM_DWELL_MS,
}: UseMenuAimParams<T>) {
  const historyRef = useRef<Point[]>([]);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTargetRef = useRef<PendingTarget<T>>(null);
  const activeGroupRef = useRef<T | null>(activeGroup);
  const onChangeGroupRef = useRef(onChangeGroup);
  const dwellMsRef = useRef(dwellMs);

  activeGroupRef.current = activeGroup;
  onChangeGroupRef.current = onChangeGroup;
  dwellMsRef.current = dwellMs;

  const cancelPendingSwitch = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    pendingTargetRef.current = null;
  }, []);

  const flushPendingSwitch = useCallback(() => {
    const pending = pendingTargetRef.current;
    cancelPendingSwitch();
    if (!pending) return;
    if (pending.kind === 'close') {
      historyRef.current = [];
      onChangeGroupRef.current(null);
    } else {
      onChangeGroupRef.current(pending.group);
    }
  }, [cancelPendingSwitch]);

  const schedulePendingSwitch = useCallback(
    (target: Exclude<PendingTarget<T>, null>) => {
      if (dwellTimerRef.current !== null) {
        clearTimeout(dwellTimerRef.current);
      }
      pendingTargetRef.current = target;
      dwellTimerRef.current = setTimeout(flushPendingSwitch, dwellMsRef.current);
    },
    [flushPendingSwitch]
  );

  const recordPoint = useCallback((point: Point): Point | null => {
    const history = historyRef.current;
    const anchorPoint = history[0] ?? null;
    history.push(point);
    while (history.length > CURSOR_HISTORY_SIZE) {
      history.shift();
    }
    return anchorPoint;
  }, []);

  const getFlyoutRect = useCallback((): Rect | null => {
    const rect = flyoutRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return rect;
  }, [flyoutRef]);

  useEffect(() => {
    if (activeGroup === null) {
      cancelPendingSwitch();
      historyRef.current = [];
    }
  }, [activeGroup, cancelPendingSwitch]);

  useEffect(() => {
    return () => {
      cancelPendingSwitch();
    };
  }, [cancelPendingSwitch]);

  const onContainerMouseMove = useCallback(
    (event: MousePointerEvent) => {
      const currentPoint: Point = { x: event.clientX, y: event.clientY };
      const anchorPoint = recordPoint(currentPoint);

      if (!pendingTargetRef.current) return;
      if (activeGroupRef.current === null) {
        cancelPendingSwitch();
        return;
      }

      const flyoutRect = getFlyoutRect();
      if (isPointInRect(currentPoint, flyoutRect)) {
        cancelPendingSwitch();
        historyRef.current = [];
        return;
      }

      if (
        shouldDelayGroupSwitch({
          anchorPoint,
          currentPoint,
          flyoutRect,
        })
      ) {
        schedulePendingSwitch(pendingTargetRef.current);
        return;
      }

      flushPendingSwitch();
    },
    [cancelPendingSwitch, flushPendingSwitch, getFlyoutRect, recordPoint, schedulePendingSwitch]
  );

  const onGroupMouseEnter = useCallback(
    (group: T, event: MousePointerEvent) => {
      const currentPoint: Point = { x: event.clientX, y: event.clientY };
      const anchorPoint = recordPoint(currentPoint);

      const currentActive = activeGroupRef.current;
      if (currentActive === null || currentActive === group) {
        cancelPendingSwitch();
        onChangeGroupRef.current(group);
        return;
      }

      const flyoutRect = getFlyoutRect();
      if (
        !shouldDelayGroupSwitch({
          anchorPoint,
          currentPoint,
          flyoutRect,
        })
      ) {
        cancelPendingSwitch();
        onChangeGroupRef.current(group);
        return;
      }

      schedulePendingSwitch({ kind: 'group', group });
    },
    [cancelPendingSwitch, getFlyoutRect, recordPoint, schedulePendingSwitch]
  );

  const onGroupClick = useCallback(
    (group: T) => {
      cancelPendingSwitch();
      historyRef.current = [];
      onChangeGroupRef.current(group);
    },
    [cancelPendingSwitch]
  );

  const onFlyoutMouseEnter = useCallback(() => {
    cancelPendingSwitch();
    historyRef.current = [];
  }, [cancelPendingSwitch]);

  const onGroupsAreaMouseLeave = useCallback(
    (event: MouseLeaveEvent) => {
      if (activeGroupRef.current === null) {
        cancelPendingSwitch();
        historyRef.current = [];
        return;
      }

      const flyoutEl = flyoutRef.current;
      if (
        flyoutEl &&
        typeof Node !== 'undefined' &&
        event.relatedTarget instanceof Node &&
        flyoutEl.contains(event.relatedTarget)
      ) {
        cancelPendingSwitch();
        historyRef.current = [];
        return;
      }

      const currentPoint: Point = { x: event.clientX, y: event.clientY };
      const anchorPoint = recordPoint(currentPoint);
      const flyoutRect = getFlyoutRect();

      if (isPointInRect(currentPoint, flyoutRect)) {
        cancelPendingSwitch();
        historyRef.current = [];
        return;
      }

      if (
        shouldDelayGroupSwitch({
          anchorPoint,
          currentPoint,
          flyoutRect,
        })
      ) {
        schedulePendingSwitch({ kind: 'close' });
        return;
      }

      cancelPendingSwitch();
      historyRef.current = [];
      onChangeGroupRef.current(null);
    },
    [cancelPendingSwitch, flyoutRef, getFlyoutRect, recordPoint, schedulePendingSwitch]
  );

  return useMemo(
    () => ({
      onContainerMouseMove,
      onGroupMouseEnter,
      onGroupClick,
      onFlyoutMouseEnter,
      onGroupsAreaMouseLeave,
      cancelPendingSwitch,
    }),
    [
      onContainerMouseMove,
      onGroupMouseEnter,
      onGroupClick,
      onFlyoutMouseEnter,
      onGroupsAreaMouseLeave,
      cancelPendingSwitch,
    ]
  );
}
