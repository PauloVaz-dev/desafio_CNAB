import path from 'path';
import { fileURLToPath } from 'url';
import { readFile } from 'fs/promises';

import request from 'supertest';
import { describe, it, expect, beforeAll } from 'vitest';

import app, { searchCompanies } from './app.js';
import { parseCnab, normalizeFilters } from '../cnabRows.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAMPLE_FILE = path.resolve(__dirname, '../cnabExample.rem');

let sampleContent;
let sampleRecords;

beforeAll(async () => {
  sampleContent = await readFile(SAMPLE_FILE, 'utf8');
  sampleRecords = parseCnab(sampleContent).records;
});

describe('searchCompanies', () => {
  it('encontra correspondências sem diferenciar maiúsculas/minúsculas', () => {
    const results = searchCompanies(sampleRecords, 'brasil');
    expect(results.length).toBeGreaterThan(0);
    const names = results.map((item) => item.companyName.toUpperCase());
    expect(names.every((name) => name.includes('BRASIL'))).toBe(true);
  });

  it('respeita filtros aplicados', () => {
    const results = searchCompanies(sampleRecords, 'brasil', normalizeFilters({ uf: 'SP' }));
    expect(results).toHaveLength(2);
    expect(results.every((item) => item.positions && item.segment === 'Q')).toBe(true);
  });

  it('retorna todos os registros filtrados quando a busca é vazia', () => {
    const results = searchCompanies(
      sampleRecords,
      undefined,
      normalizeFilters({ cep: '04711-130' }),
    );
    expect(results).toHaveLength(2);
    expect(results.every((item) => item.positions.start === 34)).toBe(true);
  });
});

describe('POST /cnab/search', () => {
  it('retorna resultados para nomes existentes', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'BRASIL');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      query: 'BRASIL',
    });
    expect(response.body.count).toBeGreaterThan(0);
    expect(Array.isArray(response.body.results)).toBe(true);
  });

  it('aplica filtro por UF', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'brasil')
      .field('uf', 'pr');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(3);
    expect(response.body.filters).toEqual({ uf: 'PR' });
  });

  it('aplica filtro por CEP', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'brasil')
      .field('cep', '04711-130');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(2);
    expect(response.body.filters).toEqual({ cep: '04711130' });
  });

  it('permite busca apenas com filtros', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('cep', '04711-130');

    expect(response.status).toBe(200);
    expect(response.body.query).toBeNull();
    expect(response.body.count).toBe(2);
  });

  it('aplica filtro por segmentos', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .query({ segments: 'Q,R' })
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'brasil');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(5);
    expect(response.body.filters).toEqual({ segments: ['Q', 'R'] });
  });

  it('retorna lista vazia quando não encontra empresas', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'empresa inexistente');

    expect(response.status).toBe(200);
    expect(response.body.count).toBe(0);
    expect(response.body.results).toEqual([]);
  });

  it('falha se nenhum arquivo for enviado', async () => {
    const response = await request(app).post('/cnab/search').field('name', 'BRASIL');

    expect(response.status).toBe(400);
    expect(response.body.error).toBeDefined();
  });

  it('falha quando nenhum critério é informado', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem');

    expect(response.status).toBe(400);
    expect(response.body.error).toBeDefined();
  });
  it('falha se segmento inválido for informado no filtro', async () => {
    const response = await request(app)
      .post('/cnab/search')
      .attach('cnab', Buffer.from(sampleContent, 'utf8'), 'cnabExample.rem')
      .field('name', 'brasil')
      .field('segments', 'X');

    expect(response.status).toBe(400);
    expect(response.body.error).toBeDefined();
  });
});
