import express from 'express';
import multer from 'multer';

import { parseCnab, filterRecords, normalizeFilters } from '../cnabRows.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB
  },
});

function normalizeQuery(query) {
  if (typeof query !== 'string') {
    return '';
  }
  return query.trim().toUpperCase();
}

function extractCompanyField(record) {
  return record.segments?.Q?.fields?.companyName;
}

function parseSegmentsParam(value) {
  if (!value) {
    return undefined;
  }

  if (Array.isArray(value)) {
    return value;
  }

  return String(value).split(',');
}

function searchCompanies(records, rawQuery, filters = {}) {
  const normalizedQuery = normalizeQuery(rawQuery);
  const hasQuery = Boolean(normalizedQuery.length);

  const filteredRecords = filterRecords(records, filters);

  return filteredRecords.reduce((results, record) => {
    const companyField = extractCompanyField(record);

    if (!companyField) {
      return results;
    }

    const companyName = companyField.value;
    const upperCompanyName = companyName.toUpperCase();
    const matchIndex = hasQuery ? upperCompanyName.indexOf(normalizedQuery) : 0;

    if (hasQuery && matchIndex === -1) {
      return results;
    }

    results.push({
      companyName,
      line: record.segments.Q.lineNumber,
      segment: 'Q',
      positions: {
        start: hasQuery ? companyField.start + matchIndex : companyField.start,
        end: hasQuery
          ? companyField.start + matchIndex + normalizedQuery.length - 1
          : companyField.end,
      },
    });

    return results;
  }, []);
}

const app = express();

app.post('/cnab/search', upload.single('cnab'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'O arquivo CNAB é obrigatório (campo "cnab").' });
  }

  const name = req.body.name ?? req.query.name;

  let filters = {};

  try {
    filters = normalizeFilters({
      uf: req.body.uf ?? req.query.uf,
      cep: req.body.cep ?? req.query.cep,
      segments: parseSegmentsParam(req.body.segments ?? req.query.segments),
    });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const hasName = typeof name === 'string' && name.trim().length > 0;
  if (!hasName && Object.keys(filters).length === 0) {
    return res.status(400).json({ error: 'Informe "name" ou ao menos um filtro (uf, cep, segments).' });
  }

  try {
    const content = req.file.buffer.toString('utf8');
    const { records } = parseCnab(content);
    const results = searchCompanies(records, hasName ? name : undefined, filters);

    const response = {
      query: hasName ? name : null,
      count: results.length,
      results,
    };

    if (Object.keys(filters).length) {
      response.filters = filters;
    }

    return res.json(response);
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Não foi possível processar o arquivo CNAB.' });
  }
});

app.use((err, req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.message });
  }

  return res.status(500).json({ error: 'Erro interno no servidor.' });
});

export { searchCompanies };
export default app;
