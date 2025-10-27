import path from 'path';
import { readFile, writeFile } from 'fs/promises';
import { fileURLToPath } from 'url';

import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import chalk from 'chalk';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_FILE = path.resolve(__dirname, 'cnabExample.rem');
const DEFAULT_JSON_OUTPUT = path.resolve(__dirname, 'cnab-export.json');
const SEGMENT_LETTER_POSITION = 14; // 1-based index used pelo layout

const SEGMENT_Q_LAYOUT = {
  companyName: { start: 34, end: 73 },
  address: { start: 74, end: 113 },
  neighborhood: { start: 114, end: 128 },
  cepPrefix: { start: 129, end: 133 },
  cepSuffix: { start: 134, end: 136 },
  city: { start: 137, end: 151 },
  state: { start: 152, end: 153 },
};

const cli = yargs(hideBin(process.argv))
  .scriptName('cnabRows.js')
  .usage('Uso: $0 [opções]')
  .option('file', {
    alias: 'f',
    type: 'string',
    describe: 'Caminho para o arquivo CNAB (opcional)',
  })
  .option('segment', {
    alias: 's',
    type: 'string',
    describe: 'Filtra os registros por segmento (P, Q ou R)',
  })
  .option('name', {
    alias: 'n',
    type: 'string',
    describe: 'Pesquisa por nome de empresa',
  })
  .option('json', {
    type: 'boolean',
    describe: 'Exporta os dados para um arquivo JSON',
    default: false,
  })
  .option('out', {
    type: 'string',
    describe: 'Define o caminho do arquivo JSON (usa cnab-export.json por padrão)',
    implies: 'json',
  })
  .check((argv) => {
    if (!argv.segment && !argv.name && !argv.json) {
      throw new Error('Informe ao menos uma ação: --segment, --name ou --json.');
    }

    if (argv.segment && !/^[pqr]$/i.test(argv.segment)) {
      throw new Error('Segmento inválido. Utilize P, Q ou R.');
    }

    return true;
  })
  .help()
  .alias('h', 'help')
  .version(false);

function sliceByPosition(line, start, end) {
  return line.slice(start - 1, end);
}

function createField(line, start, end) {
  return {
    start,
    end,
    value: sliceByPosition(line, start, end).trim(),
  };
}

function formatCep(prefix, suffix) {
  const sanitizedPrefix = prefix.replace(/\D/g, '');
  const sanitizedSuffix = suffix.replace(/\D/g, '');

  if (!sanitizedPrefix && !sanitizedSuffix) {
    return '';
  }

  if (!sanitizedSuffix) {
    return sanitizedPrefix;
  }

  return `${sanitizedPrefix}-${sanitizedSuffix}`;
}

function parseSegment(line, type, lineNumber) {
  if (type === 'Q') {
    const companyName = createField(line, SEGMENT_Q_LAYOUT.companyName.start, SEGMENT_Q_LAYOUT.companyName.end);
    const address = createField(line, SEGMENT_Q_LAYOUT.address.start, SEGMENT_Q_LAYOUT.address.end);
    const neighborhood = createField(line, SEGMENT_Q_LAYOUT.neighborhood.start, SEGMENT_Q_LAYOUT.neighborhood.end);
    const cepPrefix = createField(line, SEGMENT_Q_LAYOUT.cepPrefix.start, SEGMENT_Q_LAYOUT.cepPrefix.end);
    const cepSuffix = createField(line, SEGMENT_Q_LAYOUT.cepSuffix.start, SEGMENT_Q_LAYOUT.cepSuffix.end);
    const city = createField(line, SEGMENT_Q_LAYOUT.city.start, SEGMENT_Q_LAYOUT.city.end);
    const state = createField(line, SEGMENT_Q_LAYOUT.state.start, SEGMENT_Q_LAYOUT.state.end);

    return {
      type,
      raw: line,
      lineNumber,
      fields: {
        companyName,
        address,
        neighborhood,
        cep: {
          value: formatCep(cepPrefix.value, cepSuffix.value),
          start: SEGMENT_Q_LAYOUT.cepPrefix.start,
          end: SEGMENT_Q_LAYOUT.cepSuffix.end,
        },
        city,
        state,
      },
    };
  }

  return { type, raw: line, lineNumber };
}

function parseCnab(content) {
  const lines = content.split(/\r?\n/).filter((line) => line.length);

  if (lines.length < 4) {
    throw new Error('Arquivo CNAB inválido: não há linhas suficientes.');
  }

  const header = lines.slice(0, 2);
  const tail = lines.slice(-2);
  const body = lines.slice(2, -2);
  const firstBodyLineNumber = header.length + 1;

  const records = [];
  let currentRecord = null;

  body.forEach((line, index) => {
    const segmentType = (line[SEGMENT_LETTER_POSITION - 1] || '').toUpperCase();
    if (!segmentType) {
      return;
    }

    const lineNumber = firstBodyLineNumber + index;

    if (!['P', 'Q', 'R'].includes(segmentType)) {
      return;
    }

    if (!currentRecord || segmentType === 'P') {
      if (currentRecord) {
        records.push(currentRecord);
      }
      currentRecord = { segments: {} };
    }

    currentRecord.segments[segmentType] = parseSegment(line, segmentType, lineNumber);

    if (segmentType === 'R') {
      records.push(currentRecord);
      currentRecord = null;
    }
  });

  if (currentRecord && Object.keys(currentRecord.segments).length) {
    records.push(currentRecord);
  }

  return { header, tail, records };
}

function companyFieldFromRecord(record) {
  return record.segments?.Q?.fields?.companyName;
}

function highlightFragment(text, startIndex, length) {
  const endIndex = startIndex + length;
  return (
    text.slice(0, startIndex) +
    chalk.inverse(text.slice(startIndex, endIndex)) +
    text.slice(endIndex)
  );
}

function handleSegmentSearch(records, segment) {
  const normalizedSegment = segment.toUpperCase();
  const matches = records.filter((record) => record.segments[normalizedSegment]);

  if (!matches.length) {
    console.log(chalk.yellow(`Nenhum registro para o segmento ${normalizedSegment}.`));
    return;
  }

  console.log(chalk.bold(`Segmento ${normalizedSegment} - ${matches.length} registro(s) encontrado(s):`));
  matches.forEach((record, index) => {
    const segmentData = record.segments[normalizedSegment];
    const companyField = companyFieldFromRecord(record);

    console.log('');
    console.log(chalk.cyan(`#${index + 1} - Linha ${segmentData.lineNumber}`));
    if (companyField) {
      console.log(`Empresa: ${companyField.value}`);
      console.log(`Posições do nome: ${companyField.start} a ${companyField.end} (linha ${record.segments.Q.lineNumber})`);
    } else {
      console.log('Empresa: não disponível para este segmento.');
    }
  });
}

function handleNameSearch(records, query) {
  const normalizedQuery = query.trim().toUpperCase();
  const results = [];

  records.forEach((record) => {
    const companyField = companyFieldFromRecord(record);
    if (!companyField) {
      return;
    }

    const companyNameUpper = companyField.value.toUpperCase();
    const matchIndex = companyNameUpper.indexOf(normalizedQuery);

    if (matchIndex === -1) {
      return;
    }

    const result = {
      record,
      companyField,
      matchIndex,
      lineNumber: record.segments.Q.lineNumber,
      absoluteStart: companyField.start + matchIndex,
      absoluteEnd: companyField.start + matchIndex + normalizedQuery.length - 1,
    };

    results.push(result);
  });

  if (!results.length) {
    console.log(chalk.yellow(`Nenhuma empresa encontrada contendo "${query}".`));
    return;
  }

  console.log(chalk.bold(`Pesquisa por "${query}" - ${results.length} registro(s) encontrado(s):`));

  results.forEach((result, index) => {
    const { companyField, matchIndex, absoluteStart, absoluteEnd, lineNumber } = result;
    const highlightedName = highlightFragment(companyField.value, matchIndex, normalizedQuery.length);

    console.log('');
    console.log(chalk.green(`#${index + 1} - Linha ${lineNumber} (Segmento Q)`));
    console.log(`Nome completo: ${highlightedName}`);
    console.log(`Posição no arquivo: ${absoluteStart} a ${absoluteEnd}`);
  });
}

function buildJsonPayload(records) {
  return records
    .filter((record) => record.segments.Q)
    .map((record, index) => {
      const qSegment = record.segments.Q;
      const { companyName, address, neighborhood, cep, city, state } = qSegment.fields;

      return {
        order: index + 1,
        companyName: companyName.value,
        address: {
          street: address.value,
          neighborhood: neighborhood.value,
          city: city.value,
          state: state.value,
          cep: cep.value,
        },
        positions: {
          companyName: { line: qSegment.lineNumber, start: companyName.start, end: companyName.end },
          address: { line: qSegment.lineNumber, start: address.start, end: address.end },
          neighborhood: { line: qSegment.lineNumber, start: neighborhood.start, end: neighborhood.end },
          cep: { line: qSegment.lineNumber, start: cep.start, end: cep.end },
          city: { line: qSegment.lineNumber, start: city.start, end: city.end },
          state: { line: qSegment.lineNumber, start: state.start, end: state.end },
        },
        segments: Object.fromEntries(
          Object.entries(record.segments).map(([key, segmentData]) => [key, segmentData.lineNumber])
        ),
      };
    });
}

async function run() {
  const argv = cli.parse();

  const filePath = argv.file ? path.resolve(argv.file) : DEFAULT_FILE;
  if (!argv.file) {
    console.log(chalk.gray(`Arquivo não informado. Utilizando padrão: ${filePath}`));
  }

  let content;
  try {
    content = await readFile(filePath, 'utf8');
  } catch (error) {
    console.error(chalk.red(`Não foi possível ler o arquivo ${filePath}.`));
    throw error;
  }

  const cnab = parseCnab(content);

  if (argv.segment) {
    handleSegmentSearch(cnab.records, argv.segment);
  }

  if (argv.name) {
    handleNameSearch(cnab.records, argv.name);
  }

  if (argv.json) {
    const outputPath = argv.out ? path.resolve(argv.out) : DEFAULT_JSON_OUTPUT;
    const payload = buildJsonPayload(cnab.records);

    if (!payload.length) {
      console.log(chalk.yellow('Nenhum dado disponível para exportar.'));
      return;
    }

    await writeFile(outputPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(chalk.green(`Arquivo JSON gerado em ${outputPath}`));
  }
}

const isCliExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliExecution) {
  run().catch((error) => {
    console.error(chalk.red(error.message));
    process.exitCode = 1;
  });
}

export {
  SEGMENT_Q_LAYOUT,
  sliceByPosition,
  formatCep,
  parseSegment,
  parseCnab,
  buildJsonPayload,
};
