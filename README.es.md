# SiYuan CLI

[English](./README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [Español](./README.es.md) | [한국어](./README.ko.md)

Busca, lee y gestiona tus notas de SiYuan desde agentes de IA o la línea de comandos.

## Qué puedes hacer

- Leer el texto original con su contexto, los ID de bloque y las rutas de los documentos.
- Automatizar actualizaciones de notas, operaciones de bases de datos y exportaciones.
- Conectar agentes y scripts mediante JSON estructurado y un skill incluido en el paquete.

## Inicio rápido

Compatible con **Node.js 22 / 24 / 26 LTS**, con los últimos parches de seguridad; **se recomienda 26 LTS**. Las versiones mínimas aceptadas figuran en [package.json](package.json). También necesitas una instancia de SiYuan en ejecución y su token API.

### 1. Instalar desde npm

```bash
npm install -g @unclemicdo/siyuan-cli
```

### 2. Conectar con SiYuan

Obtén el token en **Ajustes → Autenticación → API token** de SiYuan. Crea `~/.config/siyuan-cli/config.json` y sustituye `YOUR_SIYUAN_TOKEN` por tu token:

Crea el directorio si todavía no existe:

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

Restringe los permisos del archivo y comprueba la conexión:

```bash
chmod 600 ~/.config/siyuan-cli/config.json
sy system version --json
```

### 3. Buscar y leer una nota

Sustituye la consulta por el título de una de tus notas:

```bash
sy search block --query "plan de proyecto" --types document --search-hpath --json
```

Elige un `id` de `data.blocks` en el resultado y sustituye `DOCUMENT_ID` para leer el Markdown completo:

```bash
sy doc export-md --id DOCUMENT_ID --json
```

## Usar con un agente de IA

El paquete npm incluye el skill `siyuan-cli`. Tras instalar la CLI, regístralo para tu agente; elige un comando:

```bash
# Codex
sy skill install --target-dir ~/.codex/skills

# Claude Code
sy skill install --target-dir ~/.claude/skills
```

Si ya existe una instalación, añade `--force` solo cuando quieras reemplazarla.

Después puedes pedirle al agente, por ejemplo:

> Usa siyuan-cli para encontrar las notas de planificación del proyecto, leer las fuentes y resumir las decisiones clave con referencias.

[SKILL.md](skills/siyuan-cli/SKILL.md) es la entrada del agente: relaciona tareas con comandos y carga solo la referencia necesaria.

## Crear una nota

Lista los cuadernos y sustituye `NOTEBOOK_ID` por el ID del cuaderno de destino:

```bash
sy notebook list --json
sy doc create --notebook NOTEBOOK_ID --path /CLI-Demo --json <<'EOF'
# Ejemplo de CLI

- [ ] Revisar el plan del proyecto
EOF
```

La respuesta incluye el ID del nuevo documento. Usa `block append` para añadir contenido a un documento existente y `workflow block-batch` para operaciones por lotes.

## Resumen de capacidades

| Tarea | Comandos |
| --- | --- |
| Búsqueda y contexto original | `search block`, `workflow search`, `doc outline`, `workflow read-context` |
| Documentos y bloques | `doc`, `block`, `workflow doc-upsert`, `workflow block-batch` |
| Bases de datos y relaciones | `av`, `attr`, `tag`, `ref`, `graph` |
| Plantillas, archivos y exportación | `template`, `asset`, `file`, `export` |
| Espacio actual y rutas registradas (solo lectura) | `workspace info`, `workspace list` |
| Consultas estructuradas y configuración de embeddings | `sql`, `embedding` |

La búsqueda híbrida combina resultados por palabras clave (incluida la sintaxis opcional `query` AND/OR) y semánticos. La búsqueda semántica requiere un servicio de embeddings configurado en SiYuan; las palabras clave funcionan sin él. Para documentos extensos, consulta `doc outline` antes de leer secciones específicas con `workflow read-context`.

Consulta los comandos y sus opciones con `sy --help` y `sy workflow read-context --help`.

## Configuración y compatibilidad

- La configuración anterior es persistente. También puedes usar `SIYUAN_TOKEN`, `SIYUAN_BASE_URL`, `SIYUAN_TIMEOUT` y `SIYUAN_PROFILE`. `$XDG_CONFIG_HOME` cambia el directorio de configuración predeterminado.
- Los parámetros globales van antes del comando: `sy --profile local notebook list --json`. La prioridad es parámetros → entorno → perfil elegido → valores predeterminados; el token se obtiene del entorno o del perfil.
- Usa HTTPS para conexiones remotas. Solo para un túnel cifrado de confianza, permite HTTP con `SIYUAN_ALLOW_INSECURE_HTTP=1` o `allowInsecureHttp:true` en el perfil.
- La verificación real actual se realizó con **SiYuan 3.8.10**. Las operaciones disponibles dependen de la API y los permisos del núcleo.
- Los comandos API/workflow admiten `--json`; `skill install` y `repl` son utilidades interactivas. Revisa `ok`, los errores y los resultados individuales; los fallos producen un código de salida distinto de cero.

## Documentación y desarrollo

- [Búsqueda y evidencia](skills/siyuan-cli/references/search.md)
- [Escritura, plantillas, archivos y exportación](skills/siyuan-cli/references/writes-files-exports.md)
- [Bases de datos AV](skills/siyuan-cli/references/av-rendering.md)
- [Etiquetas, referencias y grafos](skills/siyuan-cli/references/tags-links-graphs.md)
- [Embeddings y entrada privada de claves](skills/siyuan-cli/references/embedding.md)
- [Recuperación de errores](skills/siyuan-cli/references/error-handling.md)

Compilación, pruebas, aceptación real y contribuciones: [CONTRIBUTING.md](CONTRIBUTING.md).

[Notas de versión](CHANGELOG.md)

## Agradecimientos y licencia

[SiYuan](https://github.com/siyuan-note/siyuan) · [API](https://github.com/siyuan-note/siyuan/blob/master/docs/API.md) · [MIT](./LICENSE)
