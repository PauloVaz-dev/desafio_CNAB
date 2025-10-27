# Leitor de Arquivos CNAB

CLI em Node.js para leitura e exploração de arquivos CNAB posicional. Existem diferentes layouts CNAB (como 240 e 400); este projeto trabalha com o layout 400, mais antigo, bastante comum para arquivos ainda legados.

## Pré-requisitos

- Node.js ≥ 18
- npm (ou pnpm/yarn, caso prefira)

## Instalação

```bash
npm install
```

## Uso básico

```bash
node cnabRows.js [opções]
```

Se nenhum arquivo for informado, a CLI utiliza `cnabExample.rem`, que está na raiz do projeto.

### Opções disponíveis

| Opção             | Descrição                                                                                   |
|--------------------|----------------------------------------------------------------------------------------------|
| `--file, -f <caminho>` | Caminho para o arquivo CNAB. Opcional; quando ausente, o arquivo de exemplo é usado.        |
| `--segment, -s <P|Q|R>`| Lista os registros que possuem o segmento informado e exibe metadados da empresa (quando Q).|
| `--name, -n <texto>`   | Busca case-insensitive por fragmentos do nome da empresa no segmento Q.                     |
| `--json`               | Gera um arquivo JSON com dados de empresas (nome, endereço, posições).                      |
| `--uf <UF>`            | Filtra o resultado pelo UF do segmento Q (ex.: `--uf SP`).                                  |
| `--cep <CEP>`          | Filtra pelo CEP do segmento Q. Aceita dígitos ou formato `NNNNN-NNN`.                       |
| `--segments <lista>`   | Exige que o registro possua os segmentos informados (ex.: `--segments P,R`).                |
| `--out <caminho>`      | Define o caminho do JSON exportado. Só tem efeito em conjunto com `--json`.                 |
| `--help`               | Exibe ajuda inline.                                                                         |

É obrigatório informar ao menos uma ação (`--segment`, `--name` ou `--json`).

## Exemplos

Listar informações das empresas para todas as ocorrências do segmento Q:

```bash
node cnabRows.js --segment q
```

Buscar empresas cujo nome contenha “BRASIL”:

```bash
node cnabRows.js --name "brasil"
```

Exportar os dados em JSON (usando o arquivo padrão):

```bash
node cnabRows.js --json
```

Exportar JSON com um arquivo de entrada e caminho customizados:

```bash
node cnabRows.js --file ./meu.cnab --json --out ./saida/empresas.json
```

## API HTTP (Express)

Além da CLI, o projeto expõe uma API para buscas via HTTP:

1. Instale as dependências (`npm install`).
2. Inicie o servidor: `npm start` (porta padrão `3000`).

### `POST /cnab/search`

- `Content-Type`: `multipart/form-data`
- Campos:
  - `cnab` (arquivo): arquivo CNAB a ser analisado.
  - `name` (string, opcional): trecho do nome da empresa para pesquisa (case-insensitive).
  - `uf` (string, opcional): filtra pelo UF do segmento Q.
  - `cep` (string, opcional): filtra pelo CEP (aceita dígitos com ou sem hífen).
  - `segments` (string/array, opcional): lista de segmentos obrigatórios (ex.: `P,R`).

Exemplo usando `curl`:

```bash
curl -X POST http://localhost:3000/cnab/search \
  -F "cnab=@cnabExample.rem" \
  -F "name=brasil"
```

Resposta:

```json
{
  "query": "brasil",
  "count": 2,
  "filters": {
    "cep": "04711130"
  },
  "results": [
    {
      "companyName": "NTT BRASIL COMERCIO E SERVICOS DE TECNOL",
      "line": 4,
      "segment": "Q",
      "positions": {
        "start": 34,
        "end": 39
      }
    }
  ]
}
```

### Exemplos de testes (API)

Buscar por nome:

```bash
curl -X POST http://localhost:3000/cnab/search \
  -F "cnab=@cnabExample.rem" \
  -F "name=brasil"
```

Filtrar por UF:

```bash
curl -X POST http://localhost:3000/cnab/search \
  -F "cnab=@cnabExample.rem" \
  -F "name=brasil" \
  -F "uf=pr"
```

Filtrar por CEP:

```bash
curl -X POST http://localhost:3000/cnab/search \
  -F "cnab=@cnabExample.rem" \
  -F "cep=04711-130"
```

Filtrar por segmentos obrigatórios:

```bash
curl -X POST http://localhost:3000/cnab/search \
  -F "cnab=@cnabExample.rem" \
  -F "name=brasil" \
  -F "segments=Q,R"
```

> Dica: quando `name` não é enviado, o campo `query` da resposta retorna `null` e a busca considera apenas os filtros.

## Exemplos de testes (CLI)

Executar busca por segmento com filtro de UF:

```bash
node cnabRows.js --segment q --uf SP
```

Pesquisar por nome com filtro de CEP:

```bash
node cnabRows.js --name brasil --cep 04711-130
```

Exportar JSON exigindo segmentos P e R:

```bash
node cnabRows.js --json --segments P,R --out saida.json
```

Os filtros aceitam combinações: por exemplo, é possível consultar apenas por CEP (`name` em branco) ou combinar CEP e UF simultaneamente.

## Estrutura do JSON gerado

O arquivo exportado contém uma lista de objetos com o seguinte formato:

```json
[
  {
    "order": 1,
    "companyName": "NOME DA EMPRESA",
    "address": {
      "street": "ENDEREÇO COMPLETO",
      "neighborhood": "BAIRRO",
      "city": "CIDADE",
      "state": "UF",
      "cep": "12345-678"
    },
    "positions": {
      "companyName": { "line": 4, "start": 34, "end": 73 },
      "address": { "line": 4, "start": 74, "end": 113 },
      "...": {}
    },
    "segments": {
      "P": 3,
      "Q": 4,
      "R": 5
    }
  }
]
```

- `order`: ordem em que o registro aparece no arquivo.
- `positions`: offsets (1-based) úteis para rastrear os campos no arquivo original.
- `segments`: número da linha onde cada segmento do registro foi encontrado.

## Layout CNAB suportado

- Cabeçalho: 2 linhas iniciais.
- Rodapé: 2 linhas finais.
- Corpo: blocos de 3 linhas (`P`, `Q`, `R`) por registro.
- A letra do segmento fica na coluna 14.
- Campos de interesse mapeados no segmento `Q`:
  - Nome da empresa: colunas 34–73
  - Endereço: colunas 74–113
  - Bairro: colunas 114–128
  - CEP: colunas 129–136
  - Cidade: colunas 137–151
  - UF: colunas 152–153

Para layouts diferentes, ajuste os offsets no objeto `SEGMENT_Q_LAYOUT` em `cnabRows.js`.

## Desenvolvimento

O parser (`cnabRows.js`):

1. Lê o arquivo (informado ou padrão) apenas uma vez.
2. Agrupa as linhas do corpo em registros (segmentos P, Q, R).
3. Mapeia os campos relevantes do segmento Q.
4. Reaproveita o resultado para buscas (`--segment`, `--name`) e exportação (`--json`).

### Sugestões de evolução

- Suportar outros layouts (ex.: CNAB 240) e novos segmentos.
- Paginar grandes respostas (CLI e API) e suportar ordenação.
- Persistir uploads em armazenamento dedicado ou cache de consultas.

## Licença

UNLICENSED. Consulte o arquivo `package.json` para detalhes.
