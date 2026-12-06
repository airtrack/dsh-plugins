import { useEffect, useRef, useState } from 'react';
import type { ImportResult } from '../../shared/types';
import { ApiError } from '../api/http';
import { useToast } from './Toast';
import { Field } from './primitives';
import { Modal } from './Modal';
import { errorMessage } from '../lib/format';

interface Props {
  open: boolean;
  title: string;
  subtitle: string;
  entityLabel: string;
  onClose: () => void;
  onImport: (
    text: string,
    mode: 'append' | 'replace',
    strict: boolean
  ) => Promise<ImportResult>;
  onDone: () => void;
}

export function ImportModal({
  open,
  title,
  subtitle,
  entityLabel,
  onClose,
  onImport,
  onDone,
}: Props) {
  const { notify } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [strict, setStrict] = useState(true);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setText('');
    setMode('append');
    setStrict(true);
    setFileName('');
    setBusy(false);
    setError('');
    setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  }, [open]);

  async function readFile(file: File) {
    if (file.size > 64 * 1024 * 1024) {
      setError('文件不能超过 64 MB');
      return;
    }
    try {
      setText(await file.text());
      setFileName(file.name);
      setError('');
    } catch {
      setError('读取文件失败');
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) {
      setError('请粘贴内容或选择文件');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const imported = await onImport(text, mode, strict);
      setResult(imported);
      onDone();
      notify('导入完成');
    } catch (submitError) {
      setError(errorMessage(submitError, '导入失败'));
      if (submitError instanceof ApiError && Object.keys(submitError.fields).length) {
        setError(`${submitError.message}：${Object.values(submitError.fields).join('；')}`);
      }
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    onClose();
  }

  return (
    <Modal
      open={open}
      title={title}
      subtitle={subtitle}
      icon="upload"
      wide
      onClose={close}
      footer={
        result ? (
          <button className="btn primary" type="button" onClick={close}>
            完成
          </button>
        ) : (
          <>
            <button className="btn ghost" type="button" onClick={close} disabled={busy}>
              取消
            </button>
            <button className="btn primary" type="submit" form="import-form" disabled={busy}>
              {busy ? <span className="spinner" /> : null}
              开始导入
            </button>
          </>
        )
      }
    >
      {result ? (
        <ImportResultView result={result} entityLabel={entityLabel} onAnother={() => setResult(null)} />
      ) : (
        <form id="import-form" onSubmit={submit}>
          {error ? <div className="form-error">{error}</div> : null}
          <div className="form-grid">
            <Field label="导入模式" htmlFor="import-mode">
              <select
                id="import-mode"
                className="select-input"
                value={mode}
                onChange={(event) => setMode(event.target.value as 'append' | 'replace')}
              >
                <option value="append">追加到现有数据</option>
                <option value="replace">替换全部现有数据</option>
              </select>
            </Field>
            <Field label="严格模式" htmlFor="import-strict" help="严格模式下任意一行无效会导致整个导入被拒绝。">
              <label className="check-row" style={{ height: 38 }}>
                <input
                  id="import-strict"
                  type="checkbox"
                  checked={strict}
                  onChange={(event) => setStrict(event.target.checked)}
                />
                发现无效行就整体失败
              </label>
            </Field>
          </div>

          {mode === 'replace' ? (
            <div className="banner warn">
              <span className="banner-text">替换模式会覆盖当前全部{entityLabel}。建议先导出备份。</span>
            </div>
          ) : null}

          <Field
            label={`${entityLabel}文本`}
            htmlFor="import-text"
            help="每行一条；空行和以 # 开头的行会被忽略。"
          >
            <textarea
              id="import-text"
              className="textarea mono tall"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={entityLabel === '域名' ? 'ads.example.com\ntracker.example.net' : '10.0.0.1 router.lan'}
              spellCheck={false}
            />
          </Field>

          <div className="file-drop">
            <input
              ref={fileRef}
              id="import-file"
              type="file"
              accept=".txt,text/plain"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void readFile(file);
              }}
            />
            <label htmlFor="import-file">选择文本文件</label>
            <span> 或把文件拖到上方输入区域；上限 64 MB</span>
            {fileName ? <div className="file-name">{fileName}</div> : null}
          </div>
        </form>
      )}
    </Modal>
  );
}

function ImportResultView({
  result,
  entityLabel,
  onAnother,
}: {
  result: ImportResult;
  entityLabel: string;
  onAnother: () => void;
}) {
  const added = result.added ?? result.imported ?? 0;
  return (
    <div>
      <div className="banner success">
        <span className="banner-text">
          已导入 {added.toLocaleString('en-US')} 条{entityLabel}，
          跳过 {result.duplicates ?? 0} 条重复项，当前共 {result.total.toLocaleString('en-US')} 条。
        </span>
      </div>
      {result.invalid.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <div className="section-title" style={{ fontSize: 11 }}>
            无效行（{result.invalid.length}）
          </div>
          <div className="table-scroll subtable" style={{ maxHeight: 260, overflow: 'auto', marginTop: 8 }}>
            <table className="rule-table entry-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>行号</th>
                  <th>内容</th>
                  <th>原因</th>
                </tr>
              </thead>
              <tbody>
                {result.invalid.slice(0, 50).map((line) => (
                  <tr key={`${line.line}-${line.value}`}>
                    <td><span className="mono-small">{line.line}</span></td>
                    <td><span className="entry-domain">{line.value}</span></td>
                    <td><span className="entry-note">{line.reason}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.invalid.length > 50 ? (
            <div className="help-text">仅显示前 50 条无效行。</div>
          ) : null}
        </div>
      ) : null}
      <div className="form-actions">
        <button className="btn" type="button" onClick={onAnother}>
          继续导入
        </button>
      </div>
    </div>
  );
}
