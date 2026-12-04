# Siyuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

CLI de SiYuan Note orientada a agentes.

Empiece por [SKILL.md](skills/siyuan-cli/SKILL.md); lea solo la referencia de la tarea.

## Instalación y conexión

Requiere Node.js >=22.10.0, SiYuan en ejecución y un token API. La aceptación reciente de solo lectura usó SiYuan 3.8.10. Use su mecanismo habitual de credenciales; no publique tokens ni los incluya en comandos.

```bash
npm install -g @unclemicdo/siyuan-cli
export SIYUAN_BASE_URL=http://127.0.0.1:6806
export SIYUAN_TOKEN=your-token
sy system version --json
```

[Configuration / profiles](README.md#configuration)

## Skill para agentes

El paquete incluye `skills/siyuan-cli/`. El ejemplo instala para Codex; use `~/.claude/skills` para Claude Code. El modo predeterminado es enlace; `--mode copy` crea una copia. Use `--force` solo para un reemplazo intencionado.

```bash
sy skill install --target-dir ~/.codex/skills
```

## Entradas por tarea

Lea IDs conocidos con `block get` / `doc export-md`, rutas con `doc resolve-path`, títulos con `search block --types document --search-hpath`. Para agregados use `sql query` o AV.

```bash
sy workflow search --query "project decisions" --group-by doc --json
sy workflow read-context --ids <hit-id-1>,<hit-id-2> --json
sy doc create --notebook <notebook-id> --path /Projects/Alpha --json <<'EOF'
# Alpha

- [ ] Follow-up
EOF
```

Busque temas concretos, lea contexto original en lote y complete lagunas de evidencia. Presupuesto Markdown: 12000 caracteres en total, 6000 por contexto. Revise omisiones y continuación; un estado completo no garantiza exactitud ni cobertura exhaustiva.

- [Search and evidence](skills/siyuan-cli/references/search.md)
- [Writes, templates, files](skills/siyuan-cli/references/writes-files-exports.md)
- [AV databases](skills/siyuan-cli/references/av-rendering.md)
- [Tags, references, graphs](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embedding](skills/siyuan-cli/references/embedding.md)

`sy --help` → `sy <group> <command> --help`

Identidad del espacio de trabajo y rutas registradas (solo lectura):

```bash
sy workspace info --json
sy workspace list --json
```

Las rutas pertenecen al equipo del núcleo conectado. `closed:false` indica una ruta abierta/bloqueada, no necesariamente el espacio actual de este núcleo; use `info` para identificarlo. La lista puede estar vacía con permisos limitados. No se incluyen comandos para crear, eliminar, seleccionar o cambiar espacios de trabajo.

## JSON y recuperación

API/workflow: `--json`; `skill install` / `repl`: utilidades interactivas. Revise `ok`, motores y resultados individuales; use [recuperación por señales](skills/siyuan-cli/references/error-handling.md).

## Desarrollo y verificación

En el repositorio, ejecute `npm ci` y `npm run verify` para probar y compilar `dist`. El comando enlazado ejecuta `dist`; el enlace del skill sigue los documentos inmediatamente. `npm run dev -- ...` solo funciona desde la raíz del repositorio.

```bash
npm run skill:install -- --target-dir ~/.codex/skills
node scripts/acceptance-search.mjs --cases /absolute/path/cases.json --out /absolute/path/report.json
```

Los casos de solo lectura usan hechos verificados independientemente. Guarde casos e informes personales fuera de Git, por ejemplo en `docs/internal/`. Comprueban recuperación de evidencia, no calidad general de respuestas del agente. Otros scripts live pueden escribir datos; revise su alcance.

[Acceptance case schema](README.md#acceptance-case-schema)

## Agradecimientos y licencia

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/API.md) · [LICENSE](./LICENSE) (MIT)
