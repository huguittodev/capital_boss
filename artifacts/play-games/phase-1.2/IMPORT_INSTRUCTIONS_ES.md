# Instrucciones de importación masiva en Google Play Console — Capital Boss (Fase 1.2)

## Archivos generados
- ZIP para importar: `artifacts/play-games/phase-1.2/capital-boss-achievements-import.zip`
- Hoja de contacto de los 70 iconos: `artifacts/play-games/phase-1.2/achievement-icons-contact-sheet.png`
- Informe de validación: `artifacts/play-games/phase-1.2/import-validation-report.md`

## Pasos exactos (NO publicar todavía)
1. Revisa visualmente `achievement-icons-contact-sheet.png` para aprobar los 70 iconos.
2. Entra en **Google Play Console → Capital Boss (`com.capitalboss.app`) → Aumentar usuarios → Play Games Services → Configuración y gestión → Propiedades** y **verifica que el idioma `es-ES` (Español - España) está añadido** junto a `en-US` (predeterminado). *Obligatorio antes de importar `AchievementsLocalizations.csv`.*
3. Ve a **Play Games Services → Configuración y gestión → Logros**.
4. Pulsa **Importar logros** (o *Cargar / Importar archivo ZIP*) y sube `capital-boss-achievements-import.zip`.
5. Revisa cualquier advertencia o error del importador y verifica:
   - **70 logros** importados.
   - **55 estándar + 15 incrementales**.
   - **4 ocultos** (`against_all_odds`, `exclusive_acquisition`, `ultimate_rival`, `obsidian_legend`).
   - **1.305 XP totales** (695 XP reservados para Fases 2–6).
   - Traducciones **en-US** y **es-ES** correctas.
6. **NO pulses Publicar** todavía (deja el proyecto y los logros en borrador hasta probarlos en Fase 1.3–1.5).
7. En la pantalla de Logros, pulsa **Obtener recursos** → pestaña **Android** → copia o descarga el archivo XML (`games-ids.xml`) y compártelo (son IDs públicos `CgkI...`, no secretos).
8. Ejecutaremos `node scripts/play-games/importPlayGamesResources.js <ruta-games-ids.xml>` para rellenar automáticamente `src/config/playGamesAchievementMap.ts` sin copiar 70 IDs a mano.
