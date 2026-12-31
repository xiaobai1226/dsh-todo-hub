import { useEffect } from 'react';
import { useApp } from '../context.ts';

/** AI 正在做事时隔几秒看一次结果。 */
export function useDailyWatch(running: boolean | undefined): void {
  const { store } = useApp();
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(async () => {
      await store.loadDaily();
      await store.load(false);
    }, 5000);
    return () => clearInterval(timer);
  }, [running]);
}
