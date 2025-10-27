import path from 'path';
import { fileURLToPath } from 'url';
import { readFile } from 'fs/promises';

import { describe, it, expect } from 'vitest';

import {
  parseCnab,
  buildJsonPayload,
  filterRecords,
  normalizeFilters,
} from './cnabRows.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAMPLE_FILE = path.resolve(__dirname, 'cnabExample.rem');

async function loadSampleCnab() {
  return readFile(SAMPLE_FILE, 'utf8');
}

describe('parseCnab', () => {
  it('agrupa segmentos P, Q e R por registro', async () => {
    const content = await loadSampleCnab();
    const { header, tail, records } = parseCnab(content);

    expect(header).toHaveLength(2);
    expect(tail).toHaveLength(2);
    expect(records.length).toBeGreaterThan(0);
    expect(records).toHaveLength(19);

    const firstRecord = records[0];
    expect(Object.keys(firstRecord.segments)).toEqual(
      expect.arrayContaining(['P', 'Q', 'R']),
    );

    expect(firstRecord.segments.P.lineNumber).toBe(3);
    expect(firstRecord.segments.Q.lineNumber).toBe(4);
    expect(firstRecord.segments.R.lineNumber).toBe(5);
    expect(firstRecord.segments.Q.fields.companyName.value).toBe(
      'NTT BRASIL COMERCIO E SERVICOS DE TECNOL',
    );
  });
});

describe('buildJsonPayload', () => {
  it('monta a estrutura com dados e posições dos registros', async () => {
    const content = await loadSampleCnab();
    const { records } = parseCnab(content);
    const payload = buildJsonPayload(records);

    expect(payload).toHaveLength(19);

    const firstEntry = payload[0];
    expect(firstEntry.order).toBe(1);
    expect(firstEntry.companyName).toBe('NTT BRASIL COMERCIO E SERVICOS DE TECNOL');
    expect(firstEntry.address).toEqual({
      street: 'AVENIDA DOUTOR CHUCRI ZAIDAN, 1240 ANDAR',
      neighborhood: 'VILA SAO FRANCI',
      city: 'SAO PAULO',
      state: 'SP',
      cep: '04711-130',
    });
    expect(firstEntry.positions.companyName).toEqual({
      line: 4,
      start: 34,
      end: 73,
    });
    expect(firstEntry.positions.cep).toEqual({
      line: 4,
      start: 129,
      end: 136,
    });
    expect(firstEntry.segments).toEqual({
      P: 3,
      Q: 4,
      R: 5,
    });
  });

  it('aplica filtros antes de exportar', async () => {
    const content = await loadSampleCnab();
    const { records } = parseCnab(content);
    const filters = normalizeFilters({ uf: 'SP' });
    const payload = buildJsonPayload(records, filters);

    expect(payload).toHaveLength(7);
    expect(payload.every((entry) => entry.address.state === 'SP')).toBe(true);
  });
});

describe('filterRecords', () => {
  it('filtra por UF corretamente', async () => {
    const content = await loadSampleCnab();
    const { records } = parseCnab(content);
    const filtered = filterRecords(records, normalizeFilters({ uf: 'PR' }));

    expect(filtered).toHaveLength(5);
    expect(filtered.every((record) => record.segments.Q.fields.state.value === 'PR')).toBe(true);
  });

  it('filtra por CEP normalizado', async () => {
    const content = await loadSampleCnab();
    const { records } = parseCnab(content);
    const filtered = filterRecords(records, normalizeFilters({ cep: '04711-130' }));

    expect(filtered).toHaveLength(2);
    expect(
      filtered.every(
        (record) => record.segments.Q.fields.cep.value.replace(/\D/g, '') === '04711130',
      ),
    ).toBe(true);
  });

  it('filtra pela presença de segmentos obrigatórios', async () => {
    const content = await loadSampleCnab();
    const { records } = parseCnab(content);

    const recordsWithoutR = records.map((record, index) => {
      if (index === 0) {
        return {
          ...record,
          segments: {
            ...record.segments,
            R: undefined,
          },
        };
      }
      return record;
    });

    const filtered = filterRecords(recordsWithoutR, normalizeFilters({ segments: 'R' }));

    expect(filtered).toHaveLength(records.length - 1);
    expect(filtered.every((record) => record.segments.R)).toBe(true);
  });

  it('falha ao normalizar segmentos inválidos', () => {
    expect(() => normalizeFilters({ segments: 'X' })).toThrow();
  });
});
