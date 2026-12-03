import React from 'react';
import { motion } from 'framer-motion';
import {
  Badge,
  Button,
  Field,
  Input,
  Spinner,
  Switch,
  Textarea,
  tokens
} from '@fluentui/react-components';
import { Add16Regular, ArrowUpload16Regular, Delete16Regular } from '@fluentui/react-icons';
import type { CandidateInput, Criterion } from '../types';
import { DEFAULT_CRITERIA, SIX_DIM_CRITERIA } from '../lib/scoring';
import {
  decodeSpreadsheetFile,
  isStructuredCandidateSheet,
  parseCandidateSheet
} from '../lib/candidateSheet';
import { FluentDrawer } from '../components/overlays/FluentDrawer';
import { WeightAllocationBar } from '../components/charts/WeightAllocationBar';
import { apiRequest } from '../lib/api';
import { notify } from '../components/overlays/ToastHost';

export interface CreateRoomDrawerProps {
  open: boolean;
  onClose: () => void;
  onCreated: (roomCode: string) => void;
}

export const CreateRoomDrawer: React.FC<CreateRoomDrawerProps> = ({ open, onClose, onCreated }) => {
  const [title, setTitle] = React.useState('');
  const [position, setPosition] = React.useState('');
  const [blindMode, setBlindMode] = React.useState(false);
  const [criteria, setCriteria] = React.useState<Criterion[]>(() =>
    DEFAULT_CRITERIA.map((c) => ({ ...c }))
  );
  const [candidatesText, setCandidatesText] = React.useState('');
  const [dedupeByName, setDedupeByName] = React.useState(true);
  const [importedFileName, setImportedFileName] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setTitle('');
      setPosition('');
      setBlindMode(false);
      setCriteria(DEFAULT_CRITERIA.map((c) => ({ ...c })));
      setCandidatesText('');
      setDedupeByName(true);
      setImportedFileName(null);
    }
  }, [open]);

  const parsedSheet = React.useMemo(() => {
    if (!candidatesText.trim()) return null;
    if (!isStructuredCandidateSheet(candidatesText)) return null;
    return parseCandidateSheet(candidatesText, { dedupeByName });
  }, [candidatesText, dedupeByName]);

  const parsedCandidates = React.useMemo<Array<string | CandidateInput>>(() => {
    if (parsedSheet) return parsedSheet.candidates;
    return candidatesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }, [candidatesText, parsedSheet]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const text = decodeSpreadsheetFile(buffer);
      setCandidatesText(text);
      setImportedFileName(file.name);
      if (isStructuredCandidateSheet(text)) {
        const res = parseCandidateSheet(text, { dedupeByName });
        notify.success(`已解析信息表「${file.name}」，识别 ${res.candidates.length} 位应聘者`);
      } else {
        notify.info(`已载入文件「${file.name}」`);
      }
    } catch {
      notify.error('读取信息表文件失败，请确认文件为 CSV/TSV 格式');
    }
  };

  const handleAddCriterion = () => {
    setCriteria((prev) => [
      ...prev,
      { id: `crit_${Date.now()}_${prev.length}`, name: '', weight: 10, description: '' }
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify.error('请输入面试场次名称');
      return;
    }
    if (criteria.some((c) => !c.name.trim())) {
      notify.warning('请填写所有评分维度的名称');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ room: { code: string } }>('/api/admin/rooms', {
        method: 'POST',
        body: {
          title: title.trim(),
          position: position.trim(),
          blindMode,
          criteria,
          candidates: parsedCandidates
        }
      });
      notify.success(`已创建房间，房间码：${res.room.code}`, {
        description: `共配置 ${criteria.length} 个评分维度、${parsedCandidates.length} 位初始候选人`
      });
      onClose();
      onCreated(res.room.code);
    } catch (err: any) {
      notify.error(err?.message || '创建房间失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FluentDrawer
      open={open}
      onClose={onClose}
      title="创建面试房间"
      subtitle="配置面试场次、盲评保护、多维权重与初始候选人"
      width={560}
      footer={
        <>
          <Button appearance="secondary" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button
            appearance="primary"
            onClick={handleSubmit}
            disabled={submitting}
            icon={submitting ? <Spinner size="tiny" /> : undefined}
          >
            创建并生成房间码
          </Button>
        </>
      }
    >
      <form id="create-room-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 12
          }}
        >
          <Field label="面试场次名称" required>
            <Input
              value={title}
              placeholder="例如：2026秋招后端一面"
              onChange={(_, d) => setTitle(d.value)}
              required
            />
          </Field>
          <Field label="招聘岗位（选填）">
            <Input
              value={position}
              placeholder="例如：高级后端工程师"
              onChange={(_, d) => setPosition(d.value)}
            />
          </Field>
        </div>

        {/* Blind Mode Toggle Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 10,
            background: tokens.colorNeutralBackground2,
            border: `1px solid ${tokens.colorNeutralStroke2}`
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>开启盲评模式</div>
            <div style={{ fontSize: '0.78rem', color: tokens.colorNeutralForeground3, marginTop: 2 }}>
              提交本人评分前隐藏其他面试官的分数与转身意向，避免锚定偏差
            </div>
          </div>
          <Switch checked={blindMode} onChange={(_, d) => setBlindMode(d.checked)} />
        </div>

        {/* Multi-Dimensional Criteria Editor */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>评分维度与权重（决定多边形能力图）</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button
                size="small"
                appearance="subtle"
                onClick={() => setCriteria(DEFAULT_CRITERIA.map((c) => ({ ...c })))}
              >
                五维模板
              </Button>
              <Button
                size="small"
                appearance="subtle"
                onClick={() => setCriteria(SIX_DIM_CRITERIA.map((c) => ({ ...c })))}
              >
                六维模板
              </Button>
              <Button size="small" appearance="secondary" icon={<Add16Regular />} onClick={handleAddCriterion}>
                新增维度
              </Button>
            </div>
          </div>

          <WeightAllocationBar criteria={criteria} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            {criteria.map((c, idx) => (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 90px auto',
                  gap: 8,
                  alignItems: 'center'
                }}
              >
                <Input
                  value={c.name}
                  placeholder={`维度 ${idx + 1} 名称`}
                  onChange={(_, d) =>
                    setCriteria((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, name: d.value } : item))
                    )
                  }
                  required
                />
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={String(c.weight)}
                  contentAfter={<span style={{ fontSize: '0.75rem', opacity: 0.7 }}>%</span>}
                  onChange={(_, d) =>
                    setCriteria((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, weight: Number(d.value) || 0 } : item
                      )
                    )
                  }
                  required
                />
                <Button
                  appearance="subtle"
                  icon={<Delete16Regular />}
                  aria-label="删除维度"
                  disabled={criteria.length <= 1}
                  onClick={() => setCriteria((prev) => prev.filter((_, i) => i !== idx))}
                />
              </motion.div>
            ))}
          </div>
        </div>

        {/* Batch Candidates & Sheet Import */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
              初始候选人（支持导入信息表或手动录入）
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {parsedCandidates.length > 0 && (
                <Badge appearance="tint" color="brand" size="small">
                  已识别 {parsedCandidates.length} 位
                </Badge>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
              <Button
                size="small"
                appearance="secondary"
                icon={<ArrowUpload16Regular />}
                onClick={() => fileInputRef.current?.click()}
              >
                导入信息表 (CSV/TSV)
              </Button>
            </div>
          </div>

          <Textarea
            rows={4}
            resize="vertical"
            value={candidatesText}
            placeholder={'支持直接粘贴 CSV/TSV 问卷表（含「姓名」表头），或每行一位：\n张伟 | 后端开发 | 5年Java/Go\n李娜 | 后端开发 | 3年分布式系统'}
            onChange={(_, d) => {
              setCandidatesText(d.value);
              if (!d.value.trim()) setImportedFileName(null);
            }}
          />

          {parsedSheet && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: tokens.colorNeutralBackground2,
                border: `1px solid ${tokens.colorBrandStroke2}`,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: '0.78rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ color: tokens.colorBrandForeground1 }}>
                  已自动识别问卷信息表{importedFileName ? `（${importedFileName}）` : ''}：共 {parsedSheet.candidates.length} 位应聘者
                </strong>
                <Switch
                  label="合并同名重复提交"
                  labelPosition="before"
                  checked={dedupeByName}
                  onChange={(_, d) => setDedupeByName(d.checked)}
                />
              </div>
              <div style={{ color: tokens.colorNeutralForeground3 }}>
                识别列：{parsedSheet.headers.join('、')}
              </div>
              {parsedSheet.mergedDuplicateNames.length > 0 && (
                <div style={{ color: 'var(--amber-fg)' }}>
                  已合并同名重复提交（保留最新内容）：{parsedSheet.mergedDuplicateNames.join('、')}
                </div>
              )}
            </div>
          )}
        </div>
      </form>
    </FluentDrawer>
  );
};
