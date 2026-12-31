// 表单里反复用到的小部件。
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { errorMessage } from '../api.ts';
import { useApp } from '../context.ts';

/** 表单提交：忙碌状态和错误文字。 */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      if (alive.current) setError(errorMessage(e));
      return false;
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export const ErrorText = ({ text }: { text: string | null }) => (text ? <p className="th-error" role="alert">{text}</p> : null);

export const Field = ({ label, help, children }: { label: string; help?: ReactNode; children?: ReactNode }) => (
  <label className="th-field"><span>{label}</span>{children}{help}</label>
);

/** 点两次才执行。 */
export function ConfirmButton({ label, onConfirm, disabled }: { label: string; onConfirm: () => void; disabled?: boolean }) {
  const { t } = useApp();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <button type="button" className="th-btn small danger" disabled={disabled} onClick={() => { if (armed) onConfirm(); setArmed(!armed); }}>
      {armed ? t('confirmRemove') : label}
    </button>
  );
}
