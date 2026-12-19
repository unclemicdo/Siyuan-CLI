# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

[![npm version](https://img.shields.io/npm/v/@unclemicdo/siyuan-cli)](https://www.npmjs.com/package/@unclemicdo/siyuan-cli)
[![CI](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml/badge.svg)](https://github.com/unclemicdo/Siyuan-CLI/actions/workflows/check.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026%20LTS-339933)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**Dale a tu agente una base de conocimiento local que sí puede citar.**

`sy` es una CLI pensada para agentes de [SiYuan Note](https://github.com/siyuan-note/siyuan). Busca en tus notas, devuelve bloques originales con ID y rutas, lee solo el contexto que pide la pregunta y escribe con el mismo contrato JSON. El paquete incluye un skill para que Claude Code, Codex y otros agentes vayan directo de la tarea a la fuente.

## Por qué instalarlo

| Aspecto | HTTP directo / wrapper fino | `sy` |
| --- | --- | --- |
| Recuperación | Endpoint único, fácil de adivinar mal o volcar cuadernos enteros | Búsqueda híbrida (palabra clave + semántica, RRF) con `id`, `rootID` y `hPath` en cada resultado |
| Contexto y límites | Truncado silencioso o ventanas de contexto saturadas | `doc outline` + lectura acotada con `omitted.nextIds`; SQL expone el tope de 64 filas del kernel |
| Fallos parciales | Stack trace crudo o lista vacía | Diagnóstico por motor, avisos honestos (p. ej. `SEMANTIC_ONLY_RESULTS_VERIFY`), errores estructurados |
| Arranque del agente | Prompts largos o recorrer decenas de `--help` | El skill `siyuan-cli` mapea tareas al comando más corto y carga solo la referencia necesaria |

Sin adivinar endpoints ni bucles de `--help`: los agentes empiezan a recuperar evidencia citada desde la primera llamada.

Ejemplo de salida de `sy workflow search --json` (sintético y recortado):

```json
{
  "ok": true,
  "command": "workflow.search",
  "data": {
    "status": "complete",
    "engines": {
      "semantic": { "ok": true, "enabled": true, "status": "enabled", "count": 4, "matchedBlockCount": 4, "error": null },
      "keyword": { "ok": true, "count": 2, "matchedBlockCount": 2, "error": null }
    },
    "warnings": [],
    "pagination": { "page": 1, "pageSize": 10, "candidateCount": 5, "truncated": false, "nextPage": null, "scope": "candidate-window", "orderingStable": false },
    "results": [
      {
        "id": "20260101000000-0000012",
        "rootID": "20260101000000-0000001",
        "hPath": "/Projects/Alpha",
        "type": "NodeParagraph",
        "content": "Publicar v2 tras congelar la API el viernes.",
        "source": "both"
      }
    ]
  }
}
```

## Instalación

Requiere **Node.js 22 / 24 / 26 LTS** (se recomienda 26) y una instancia de SiYuan en ejecución. Los parches mínimos están en [package.json](package.json). `sy` llama a la API de tu kernel; no aloja notas ni edita archivos `.sy` sin conexión.

```bash
npm install -g @unclemicdo/siyuan-cli
```

Registra el skill incluido en el directorio que tu agente ya carga:

```bash
# Claude Code
sy skill install --target-dir ~/.claude/skills

# Codex
sy skill install --target-dir ~/.codex/skills

# Cursor y otros agentes que cargan ~/.agents/skills
sy skill install --target-dir ~/.agents/skills
```

Si omites `--target-dir`, se detecta `~/.claude/skills`, `~/.codex/skills` o `~/.agents/skills`. Por defecto crea un enlace simbólico (`--mode link`); usa `--mode copy` para una copia independiente y añade `--force` solo al sustituir una instalación existente. Para una carpeta de skills del proyecto, pasa esa ruta de forma explícita.

Copia el token de **Ajustes → Autenticación → API token** en SiYuan. Comprobación rápida en una línea (sin archivo):

```bash
SIYUAN_BASE_URL=http://127.0.0.1:6806 SIYUAN_TOKEN=YOUR_SIYUAN_TOKEN sy system version --json
```

O guárdalo una vez para uso persistente:

```bash
mkdir -p ~/.config/siyuan-cli
```

```json
{
  "defaultProfile": "local",
  "profiles": {
    "local": {
      "baseUrl": "http://127.0.0.1:6806",
      "token": "YOUR_SIYUAN_TOKEN"
    }
  }
}
```

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

Luego pide al agente, por ejemplo:

> Usa siyuan-cli (`sy`) para encontrar las notas de planificación del proyecto, leer las fuentes y resumir las decisiones clave con referencias.

Los agentes que **usan** `sy` sobre notas empiezan en [SKILL.md](skills/siyuan-cli/SKILL.md). Los que **modifican este repositorio** empiezan en [AGENTS.md](./AGENTS.md).

## Pruébalo

Búsqueda por tema — la ruta por defecto del agente — y después el contexto original:

```bash
sy workflow search --query "plan del proyecto" --group-by doc --json
sy workflow read-context --ids BLOCK_ID --json
```

Esquema de un documento largo antes de leer un apartado, o título conocido / exportación completa:

```bash
sy doc outline --id DOCUMENT_ID --json
sy search block --query "plan del proyecto" --types document --search-hpath --json
sy doc export-md --id DOCUMENT_ID --json
```

Crea una nota (sustituye `NOTEBOOK_ID` por el ID de `notebook list`):

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# Demo CLI

- [ ] Revisar el plan del proyecto
EOF
```

Añade a un documento existente con `block append`; varias escrituras de bloque con `workflow block-batch`.

## Qué cubre `sy`

| Lo que necesitas | Empieza aquí |
| --- | --- |
| Un tema o un hecho parafraseado | `workflow search --group-by doc`, luego `workflow read-context` |
| Un documento largo y estructurado | `doc outline`, luego `workflow read-context` sobre el apartado |
| Un título, una ruta o el documento de un bloque | `search block --types document --search-hpath`, `doc resolve-path`, `path block-doc` |
| Crear o actualizar notas | `doc create`, `block append`, `workflow doc-upsert`, `workflow block-batch` |
| Bases de datos, etiquetas, retroenlaces | `av`, `attr`, `tag`, `ref`, `graph` |
| Plantillas, archivos, recursos | `template`, `asset`, `file`, `export` |
| Conteos y agregados | `sql query`, `workflow sql-report` |
| Identidad del espacio de trabajo (solo lectura) | `workspace info`, `workspace list` |
| Modelo / índice de embeddings | `embedding` |

La búsqueda semántica necesita un servicio de embeddings en SiYuan; la de palabras clave funciona sin él. Descubre las opciones con `sy --help`.

## Fiabilidad y seguridad

- **Degradación elegante:** la búsqueda híbrida fusiona resultados de palabra clave y semántica (RRF) y sigue útil si falla un motor. Como el endpoint semántico de SiYuan no devuelve puntuaciones de similitud, los resultados solo semánticos emiten `SEMANTIC_ONLY_RESULTS_VERIFY`.
- **Truncado explícito en todo el flujo:** `workflow read-context` usa presupuestos justos max-min y devuelve `omitted.nextIds`; `sql query` sin `LIMIT` expone el tope de 64 filas del kernel mediante `meta.truncated: true`.
- **Transporte y archivos reforzados:** redirecciones desactivadas, límite de 32 MiB en JSON descomprimido, HTTPS obligatorio en hosts remotos, claves sin eco, escrituras atómicas y reversión automática si falla la sustitución del skill.
- **Versiones verificadas:** validado en vivo con **SiYuan 3.8.10 y 3.9.0**, CI en Node 22 / 24 / 26 LTS con `npm audit` y guardián de artefactos públicos, y publicación con npm trusted publishing y provenance.

## Configuración

- El archivo anterior es persistente. También puedes usar `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT` y `SIYUAN_PROFILE`. `$XDG_CONFIG_HOME` sustituye el directorio de configuración.
- Los flags globales van antes del comando, por ejemplo `sy --profile local notebook list --json`. Los flags sustituyen el entorno, luego el perfil elegido, luego los valores por defecto; el token API sale del entorno o del perfil.
- Usa HTTPS en conexiones remotas. Solo en un túnel cifrado de confianza permite HTTP con `SIYUAN_ALLOW_INSECURE_HTTP=1` o `allowInsecureHttp: true` en el perfil.
- Las operaciones disponibles dependen de la API del kernel de SiYuan y de los permisos.
- Los comandos API y workflow admiten `--json`. `skill install` y `repl` son interactivos. Comprueba `ok`, los detalles de error y los resultados por ítem; los fallos salen con código distinto de cero.

## Documentación

Skill en tiempo de ejecución (tarea → comando): [SKILL.md](skills/siyuan-cli/SKILL.md)

- [Búsqueda y evidencia](skills/siyuan-cli/references/search.md)
- [Escritura, plantillas, archivos y exportaciones](skills/siyuan-cli/references/writes-files-exports.md)
- [Bases AV](skills/siyuan-cli/references/av-rendering.md)
- [Etiquetas, referencias y grafos](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embeddings y clave privada](skills/siyuan-cli/references/embedding.md)
- [Recuperación de errores](skills/siyuan-cli/references/error-handling.md)

Trabajar en este repositorio: [AGENTS.md](./AGENTS.md). Compilación, pruebas, aceptación en vivo y publicaciones: [CONTRIBUTING.md](CONTRIBUTING.md).

[Notas de la versión](CHANGELOG.md)

## Agradecimientos y licencia

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
