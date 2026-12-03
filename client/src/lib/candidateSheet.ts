import type { CandidateInput, CandidateProfileField } from '../types';

const NAME_EXACT_RE = /^(姓名|名字|候选人姓名|候选人|应聘者姓名|应聘者|选手姓名|选手|学生姓名|name)$/i;
const NAME_SUBSTR_RE = /姓名|名字|候选人|应聘者|name/i;
const META_HEADER_RE = /提交时间|填写\s*id|答卷\s*id|记录\s*id|答题时间|用时|序号|编号|ip|来源|渠道|^id$/i;
const LONG_HEADER_RE = /简介|介绍|经历|备注|说明|优势|特长|陈述|原因|想法|规划|项目|获奖|bio|resume|intro|note/i;
const ROLE_HEADER_RE = /^(应聘岗位|岗位|职位|意向岗位|方向|组别|志愿|专业班级|专业|班级|role|position)$/i;

export interface ParsedCandidateSheetResult {
  candidates: CandidateInput[];
  headers: string[];
  totalRows: number;
  mergedDuplicateNames: string[];
}

/**
 * Decode uploaded CSV/TSV bytes: tries strict UTF-8 first, then falls back to GB18030 (GBK)
 * so Excel / WPS / 腾讯问卷 Chinese CSV exports never turn into garbled characters.
 */
export function decodeSpreadsheetFile(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buffer);
    } catch {
      return new TextDecoder('utf-8').decode(buffer);
    }
  }
}

/**
 * RFC 4180 delimited table parser supporting CSV (comma) and TSV (tab),
 * UTF-8 BOM stripping, escaped double quotes (""), and multi-line quoted cells.
 */
export function parseDelimitedRows(rawText: string): string[][] {
  if (typeof rawText !== 'string') return [];
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const firstNl = text.search(/\r?\n/);
  const firstLine = firstNl === -1 ? text : text.slice(0, firstNl);
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount >= 1 && tabCount > commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
      continue;
    }
    cell += ch;
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) {
    rows.push(row);
  }

  return rows;
}

function findNameColumnIndex(headers: string[]): number {
  const exact = headers.findIndex((h) => NAME_EXACT_RE.test(h));
  if (exact !== -1) return exact;
  return headers.findIndex((h) => NAME_SUBSTR_RE.test(h));
}

export function isStructuredCandidateSheet(rawText: string): boolean {
  const rows = parseDelimitedRows(rawText);
  if (rows.length < 2 || rows[0].length < 2) return false;
  const headers = rows[0].map((h) => h.trim());
  return findNameColumnIndex(headers) !== -1;
}

function cleanCellValue(raw: string | undefined): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/^[ \t]+/gm, '')
    .trim();
}

function formatCompactTag(label: string, value: string): string {
  const cleanLabel = label.trim();
  const cleanVal = value.trim();
  if (!cleanVal) return '';
  if (/\bor\b|或/i.test(cleanLabel)) {
    return cleanVal;
  }
  if (/暑期集训|集训/.test(cleanLabel)) {
    return `暑期集训:${cleanVal}`;
  }
  const shortLabel = cleanLabel
    .replace(/^(是否|能否接受|能否|请问)/, '')
    .replace(/[？?：:\s]+$/g, '')
    .trim();
  if (!shortLabel || shortLabel.length > 10) {
    return cleanVal;
  }
  return `${shortLabel}:${cleanVal}`;
}

export function parseCandidateSheet(
  rawText: string,
  { dedupeByName = true }: { dedupeByName?: boolean } = {}
): ParsedCandidateSheetResult {
  const rows = parseDelimitedRows(rawText);
  if (rows.length < 2) {
    return {
      candidates: [],
      headers: rows[0]?.map((h) => h.trim()) || [],
      totalRows: 0,
      mergedDuplicateNames: []
    };
  }

  const headers = rows[0].map((h, i) => h.trim() || `字段${i + 1}`);
  const nameIdx = findNameColumnIndex(headers);
  if (nameIdx === -1) {
    return { candidates: [], headers, totalRows: 0, mergedDuplicateNames: [] };
  }

  const roleIdx = headers.findIndex((h, i) => i !== nameIdx && ROLE_HEADER_RE.test(h));
  const bioIdx = headers.findIndex((h, i) => i !== nameIdx && LONG_HEADER_RE.test(h));

  const candidates: CandidateInput[] = [];
  const indexByName = new Map<string, number>();
  const mergedDuplicateNames: string[] = [];
  let totalRows = 0;

  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    const name = cleanCellValue(row[nameIdx]).replace(/\s+/g, ' ');
    if (!name) continue;
    totalRows += 1;

    const profileFields: CandidateProfileField[] = [];
    const tagParts: string[] = [];
    let firstLongVal = '';

    if (roleIdx !== -1) {
      const explicitRole = cleanCellValue(row[roleIdx]);
      if (explicitRole) tagParts.push(explicitRole);
    }

    for (let c = 0; c < headers.length; c += 1) {
      if (c === nameIdx) continue;
      const label = headers[c];
      const value = cleanCellValue(row[c]);
      if (!value) continue;

      let category: 'tag' | 'long' | 'meta' = 'tag';
      if (META_HEADER_RE.test(label)) {
        category = 'meta';
      } else if (LONG_HEADER_RE.test(label) || value.length > 24 || value.includes('\n')) {
        category = 'long';
      }

      profileFields.push({ label, value, category });

      if (category === 'long' && !firstLongVal) {
        firstLongVal = value;
      }

      if (category === 'tag' && c !== roleIdx && tagParts.length < 3) {
        const formatted = formatCompactTag(label, value);
        if (formatted && !tagParts.includes(formatted)) {
          tagParts.push(formatted);
        }
      }
    }

    const role = tagParts.join(' · ');
    const resumeNote = bioIdx !== -1 ? cleanCellValue(row[bioIdx]) : firstLongVal;
    const candidate: CandidateInput = {
      name,
      role,
      resumeNote,
      profileFields
    };

    const key = name.toLowerCase();
    if (dedupeByName && indexByName.has(key)) {
      const existingIdx = indexByName.get(key)!;
      candidates[existingIdx] = candidate;
      if (!mergedDuplicateNames.includes(name)) {
        mergedDuplicateNames.push(name);
      }
    } else {
      indexByName.set(key, candidates.length);
      candidates.push(candidate);
    }
  }

  return {
    candidates,
    headers,
    totalRows,
    mergedDuplicateNames
  };
}
