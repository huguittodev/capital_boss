# Capital Boss
## Investigación competitiva y diseño integral de jugabilidad
**4 de diciembre de 2026 · Documento de producto y especificación para Antigravity**

### Resumen ejecutivo
Capital Boss no necesita convertirse en una reproducción de las tablas de Business Empire. Su ventaja debe ser combinar la accesibilidad de un idle tycoon con la libertad de dirigir empresas auténticamente distintas. El objetivo es que un jugador tenga varias estrategias viables, conserve sus negocios favoritos y tenga algo interesante que decidir tanto en una sesión de un minuto como en una de veinte.

La propuesta incluye los cinco sectores presentes en el código y 20 sectores adicionales, más un sistema de holdings no destructivos, economía conectada, mercados regionales, competidores, contratos, automatización, adquisiciones, inversiones y objetivos de largo plazo. Todo se contempla dentro del alcance anterior al lanzamiento comercial; las etapas son dependencias técnicas, no contenido reservado para actualizaciones posteriores.

**Alcance de evidencia.** Revisión estática mediante GitHub del árbol y archivos seleccionados de `main`, commit `85e7d14c956e37b884216b2a7e0e1000a07f2404`. No se ha ejecutado la aplicación ni sus tests. Business Empire: se contrastaron tiendas oficiales, changelogs, canal de la comunidad, wiki y discusiones de jugadores. La versión Android 1.25.28 (23/11/2026) aparece en AppsXray [2], pero no se ha instalado ni inspeccionado su código. La wiki ofrece datos de versiones mezcladas y algunas páginas bloquean la lectura directa; las cifras son referencias documentadas, no una extracción exhaustiva de la build actual. Los datos no verificables se marcan ND. Todos los importes de jugabilidad son dólares ficticios; M = millón, B = mil millones, T = billón (10^12).

# 1. Business Empire: inventario y modelo económico

La ficha oficial [1] confirma el bucle de negocios, inversión y lujo. El índice comunitario [3] recoge 11 familias empresariales tradicionales y tres fusiones históricas. Las notas de versión [4] confirman tres deportes adicionales y dos fusiones nuevas: hotelería y blockchain. En conjunto, 19 entradas si contamos las cuatro modalidades deportivas por separado y las cinco fusiones, sin contar variantes de tienda/fábrica. La descripción de tienda menciona restaurantes genéricamente, pero no he verificado un negocio independiente de restauración en el catálogo, por lo que no lo cuento como confirmado. No confundir inversiones inmobiliarias o bursátiles con negocios de gestión.

| Empresa | Entrada / inversión | Ingreso o recompensa documentada | Participación |
|---|---|---|---|
| Tienda local | $4.899 | $102,06 → $1.520,05/h | Baja |
| Cadena pequeña de tiendas | $12.999 | $324,97 → $5.898,68/h | Baja |
| Cadena grande de tiendas | ND | hasta $35.863,06/h | Baja |
| Taxi | $9.999 + flota | $560–13.050/h por vehículo de referencia | Media |
| Transporte de mercancías | $19.899 + flota | $1.750 o $3.800/h por vehículo | Media |
| Fábrica pequeña | $24.999 | $520 → $8.723,78/h | Baja |
| Fábrica grande | $184.990 | $3.853 → $8.450.963,67/h según wiki; confirmar | Baja |
| Constructora | ND + materiales | $19.762 por casa / $6,83M por rascacielos, ejemplos antiguos | Alta |
| Concesionario | $40.000 + inventario | Margen por venta, no salario fijo/h | Alta |
| IT | ND + plantilla | $30.000–14.650M por proyecto (tabla histórica) | Alta |
| Banco | $10M | Variable; $5,05–19,67B/h en ejemplo de wiki | Media |
| Fútbol | ND | $4M–100M por victoria; patrocinios hasta $45M/h documentados | Alta |
| Baloncesto, béisbol, hockey | ND | Premios/patrocinios variables; máximos ND | Alta |
| Petróleo y gas | ND; ~40T desarrollo | $21,55M/h inicial → ~13,1B/h | Baja al máximo |
| Aerolínea | $13B; ~2,8T al máximo | hasta ~$11,8B/h | Media |
| Marca de ropa (fusión) | Requisitos + inversión | $421.300 → $1,75M/h base histórica; colecciones adicionales | Alta |
| Agencia espacial (fusión) | $450M + requisitos | $40,35M → $168M/h | Baja |
| Holding (fusión) | $5B + banco y acciones | $2,236B → $8,7B/h | Baja |
| Industria hotelera (fusión) | ND | $992.073,62 citado por jugador, no máximo verificado | ND |
| Plataforma blockchain (fusión) | ND | ~60M/h según jugador, no máximo verificado | ND |

**Lectura:** no ordenar por cifra sin distinguir ingreso bruto, neto, premio puntual, inversión total, impuestos y versión. No sumar los máximos como si fueran simultáneamente alcanzables. Las siguientes fichas explican la evidencia y la traducción al diseño propio.

## 1.1 Tiendas y fábricas: mejoras escalonadas
- Tiendas: tres escalas, compra inicial, inversión en niveles sucesivos y renta pasiva. La cadena grande al nivel 10 sirve de requisito para moda. Referencias [5, 6].
- Fábricas: dos escalas, mejora de capacidad mediante inversión y tiempo; la pequeña al nivel 20 se utiliza en moda y la grande al nivel 50 en la agencia espacial. La cifra de máximo de fábrica grande de la wiki resulta muy superior a otros ejemplos de renta: conservar como dato provisional, no como cifra de balance fiable. [7, 12]
- Qué atrae: mejora visible, retorno previsible, desbloqueo posterior. Qué falla: al escalar el patrimonio, las mejoras fijas pierden utilidad. Capital Boss: red de sucursales por barrios, demanda, inventario, franquicias y contratos de suministro; permitir automatizar cada nueva unidad.

## 1.2 Taxi y transporte: capacidad y elección de activos
Taxi inicia con cinco plazas. Las ampliaciones de 5, 10 y 20 cuestan $17.500, $50.000 y $140.000; hay seis clases de servicio con referencias de $560, $954, $1.180, $2.420, $5.040 y $13.050/h. La vida útil condiciona el retorno: un vehículo económico documentado cuesta $10.800 y produce $560/h durante 41,6h, beneficio antes de otros costes $12.496. [8]

Transporte inicia con cinco plazas y ampliaciones equivalentes por $30.000, $80.000 y $200.000. Vehículos urbanos producen $1.750/h y de larga distancia $3.800/h en el ejemplo comunitario. El cálculo de kilometraje de esa fuente es una hipótesis, no una fórmula confirmada. [9]

Aprendizaje: comparar rendimiento y capacidad funciona, pero comprar cientos de unidades individualmente se vuelve tedioso. Mejor una empresa de movilidad inteligente con demanda por zona y una de logística con contratos de rutas, almacenes y combustible. Comprar por lotes, asignar automáticamente y reemplazar flota con presupuesto.

## 1.3 Constructora: capital bloqueado y entregas
Se compran recursos, se elige un edificio y se espera a la construcción para vender/cobrar. Las guías citan viviendas, oficinas, centros comerciales, apartamentos y rascacielos. Una tabla comunitaria antigua estima casa: $19.762 de beneficio en 3h (~$6.587/h equivalente); rascacielos: $6.826.850 en 35h (~$195.053/h). No son rentas continuas; si el capital o las obras terminadas quedan ociosas, el retorno efectivo cambia. La actualización añadió compra rápida de materiales y edificios nuevos. Se requieren $60M de ganancias acumuladas en la fusión espacial histórica. [4, 10, 12]

Capital Boss: una promotora elige terreno, proyecto, proveedor, plazo, calidad y destino (venta o alquiler); la obra terminada aparece físicamente en su cartera inmobiliaria. Los contratos de construcción externa generan ingresos y los inmuebles propios no deben duplicarse en patrimonio.

## 1.4 Concesionario: detectar oportunidades
Apertura $40.000; compra de vehículos usados, reparación de seis componentes y reventa. La wiki indica venta automática dentro de 30 minutos, tres segmentos (generalista, lujo/deportivo y premium), cambios de especialidad de una hora y taller de cinco plazas ampliable a 10 por $30.000 y 40 por $120.000, con una ampliación final de $1,3M de capacidad no confirmada. Los segmentos tienen precios medios comunitarios de ~$22.947, ~$177.437 y ~$8,31M. [11]

El rendimiento depende de compra, estado, coste de reparación, precio final, fiscalidad y tiempo. Fórmula de análisis: margen = venta neta − adquisición − reparación − costes. Una operación excepcional no equivale a beneficio permanente. Capital Boss: casa de subastas y restauración con inspección, historial, estimación de valor, negociación, restauración selectiva y compradores NPC. Esta es una de las mejores mecánicas para sesiones activas tempranas.

## 1.5 IT: personal, asignación y cartera de proyectos
La tabla comunitaria [13] describe seis roles: programadores junior, middle y senior; diseño; líder de equipo y QA. Habilidades y sueldos varían. Los requisitos combinan puntos de habilidad, excepto el líder individual. El jugador contrata, asigna equipos y cobra al terminar; paga sueldos incluso con empleados sin proyecto. Ejemplos de pagos históricos, no beneficio neto:

| Proyecto | Pago por entrega |
|---|---:|
| Maquetación | $30.000 |
| Web corporativa | $266.700 |
| E-commerce | $1.019.800 |
| Software de almacén | $8.292.800 |
| Reconocimiento facial | $28.574.700 |
| Cálculos de ingeniería | $55.760.000 |
| Gestión de vuelos | $75.480.000 |
| Juego AAA | $116.471.250 |
| Ecosistema digital | $3.858.075.000 |
| Sistema operativo | $14.650.000.000 |

Un usuario de la wiki declara ~$350B/h con 18.000 empleados y $8,7B/h de salarios; es un caso anecdótico, no un máximo comprobado. El atractivo radica en gestionar proyectos simultáneos, no en miles de contrataciones manuales. Capital Boss: agencia de ingeniería con ofertas competitivas, estimación de plazos, equipos reutilizables, QA, clientes recurrentes y automatización de asignación. Diferenciarla del SaaS por ingresos de contratos frente a suscripciones.

## 1.6 Banco: tipos de interés y capitalización
Cuesta $10M; capacidad inicial $15M. La tabla de la wiki alcanza nivel 35, capacidad ~$520,49B; la actualización 1.25 modificó la lógica de ingresos. A 6,30% depósitos y 9,60% créditos, la wiki reporta $5,05–19,67B/h, mientras discusiones posteriores mencionan alrededor de $8B/h. No existe una tasa universalmente verificada para maximizar el banco actual. Una guía de noviembre de 2026 corrobora capacidad de nivel 35 mediante captura, pero no todas las fórmulas. [14, 15, 4, 20]

La fusión histórica a holding requiere $420B en bóveda bancaria, $40B en cartera bursátil y $5B de inversión. El banco atrae por su escalado y por ajustar tipos. Capital Boss: depósitos como pasivo, préstamos como activo, reserva de liquidez, riesgo crediticio, vencimientos y reputación; no sumar los depósitos de clientes a la fortuna personal. Los tipos elevados tendrán efectos contrapuestos y no habrá un ajuste perfecto universal.

## 1.7 Clubes deportivos: competición y trofeos
Fútbol permite fichajes, valoración, ligas y publicidad. Tabla comunitaria [16]: ligas con requisitos de rating 0, 70, 80 y 90; primer premio $4M, $6M, $50M y $100M respectivamente. Patrocinios de 4–10h dependen de valoración: ejemplos $250.000/h a rating 50 y $45M/h a rating 96. La actualización añadió baloncesto, béisbol y hockey; no se han obtenido tablas comparables completas para los tres. La wiki de baloncesto avisa de premios inferiores, sin validación en la versión más reciente [17].

La afición al equipo y la incertidumbre competitiva son distintos de la renta pasiva. Capital Boss: temporadas, tácticas, cantera, fichajes, contratos, afición y estadios. Deportes y esports comparten motor de competición pero reglas y decisiones particulares.

## 1.8 Petróleo y gas: cadena de contratos
La wiki [18] documenta producción por instalación de 1.184 barriles/día por $180M y 215.000 m³ de gas/día por $64M. El jugador compra capacidad para satisfacer contratos crecientes; arranca con una renta documentada de $21,55M/h y termina cerca de $13,1B/h con inversión de casi $40T. Retorno simple orientativo a nivel máximo: $40T / $13,1B/h ≈ 3.053 horas (127 días) sin considerar ingresos intermedios ni costes. No es una estimación exacta de rentabilidad.

Capital Boss: concesiones, extracción, demanda, refino, energía y acuerdos de suministro. La estrategia será escoger entre contratos estables y ventas a precio variable; no limitarse a comprar miles de pozos.

## 1.9 Aerolínea: completar una red
La wiki [19] documenta $13B de entrada, 112 rutas domésticas y 110 internacionales, licencia internacional $82,8B, cuatro clases de avión y compra de licencias regionales. Requiere asignar flota a rutas y mantenerla para evitar suspensión (48h en la fuente; un comentario posterior habla de tres días). Coste total de desarrollo aproximado $2,8T y máximo $11,8B/h. La propia wiki advierte errores en ciertos recuentos de aviones: no son datos fiables para replicar ruta a ruta. Retorno bruto simple al máximo ~237 horas, sin impuestos, mantenimiento ni renta previa.

La satisfacción viene de completar una red visual, elegir aviones y abrir destinos. Capital Boss: comenzar regional, expandir a carga/low cost/premium, asignar capacidad en mapa, precios, demanda estacional, ocupación, gastos de combustible, mantenimiento suave y gestión delegable. No castigar con 0 ingresos al dormir.

## 1.10 Las cinco fusiones identificadas
**Moda.** Requiere cadena grande nivel 10, fábrica pequeña nivel 20 y flota de 2 vehículos de larga distancia y 8 urbanos. La versión histórica mejora a través de diseño, producción, campaña y lanzamiento: de $421.300/h a $1,75M/h. La versión posterior añade colecciones cada 8h con efecto durante 48h, combinando estilo, calidad, precio y público. Jugadores mencionan picos de $50B/h o más, sujetos a inversión, acierto y boosts; no es renta permanente confirmada [6, 20, 21]. Este sistema es un caso especialmente interesante de creatividad, elección y rentabilidad temporal.

**Espacial.** Requiere fábrica grande 50, constructora con $60M de ganancias y transporte con 250 vehículos de larga distancia y 100 urbanos. La inversión de fusión es $450M; las mejoras de investigación, licencias, equipo, cohete, marketing y lanzamiento suman $1,96B adicionales en la tabla. Pasa de ~$40,35M/h a $168M/h. [12] Capital Boss debe permitir contratos y misiones repetibles, no una cadena de botones que termina en renta fija.

**Holding.** Fusión de banco e inversión bursátil bajo los requisitos descritos antes. Cuatro mejoras históricas (investigación, negociación, adquisición, aprobación) elevan renta de ~$2,236B/h a $8,7B/h; costes posteriores suman $124,0035B. [12] En Capital Boss las filiales permanecen activas, con contabilidad consolidada y contratos internos.

**Hoteles y blockchain.** El changelog y canal comunitario confirman ambas fusiones [4]. Hay usuarios que mencionan hotel con ~$992K/h y blockchain con ~$60M/h, sin datos suficientes para confirmar requisitos, niveles, coste ni techo. Otros solicitan hacerlas más interactivas [22]. No inventar tablas. Propuesta propia: hotel con habitaciones y tarifas, temporada, eventos, valoraciones y paquetes; infraestructura blockchain ficticia B2B basada en rendimiento, costes y adopción (no apuestas ni dinero real).

## 1.11 Sistemas periféricos y retención
Business Empire añade clicker, niveles, tarjetas, acciones/dividendos, cripto, inmuebles, colecciones, residencia, insignias, impuestos y ranking. Inversiones ofrecen diversificación y compra de activos, mientras colecciones ofrecen aspiración y gasto. La wiki describe insignias de fortuna y negocios específicos [23]; estas metas pueden incentivar repetir los mismos sectores, en lugar de experimentar. La ficha y reseñas oficiales [1, 24] muestran que algunos jugadores valoran jugar offline a su ritmo, pero critican anuncios tras compras, falta de escalabilidad y ausencia de objetivos tardíos. No tenemos datos internos de retención ni una muestra representativa de reseñas: estas son señales cualitativas.

# 2. Qué atrae al jugador y qué convertir en diseño

| Señal observada | Hipótesis de diseño | Acción para Capital Boss |
|---|---|---|
| Moda: colecciones y combinaciones | Crear un producto y descubrir si funciona | Diseñador de productos con tendencias variables y varias soluciones rentables |
| IT: seleccionar empleados y cobrar proyectos | Planificación y entregas que dan satisfacción | Equipos reutilizables, contratos, calidad, reputación y pagos por hitos |
| Taxi / aerolínea: ampliar flota y completar destinos | Colección + progreso visual | Mapa empresarial, asignación en lote y optimización de rutas |
| Concesionario: comprar barato, reparar, vender | Evaluar ofertas y asumir riesgo controlado | Subastas transparentes, información parcial y tasación |
| Banco / petróleo: ingreso alto sin microgestión | Sensación de libertad y progreso autónomo | Negocios pasivos y directivos con presupuestos y estrategias |
| Deportes: fichar y competir | Apego emocional, resultados variables | Temporadas, historias de rivales, cantera, trofeos |
| Holdings y riqueza | Metas de largo plazo | Grupos empresariales no destructivos, ciudades, rankings NPC, proyectos únicos |
| Quejas por anuncios y tareas repetitivas | Fricción reduce satisfacción | Recompensados optativos, compra múltiple, automatización, sin castigo por ausencia |

Tres escalas de interacción: **20–90 s** para decisiones rápidas; **3–15 min** para proyectos y operaciones activas; **horas/días** para grandes hitos que continúan offline. No usar rachas que se pierdan al desconectarse ni presión por ver anuncios. La hipótesis de retención se comprobará con acciones voluntarias, no solo tiempo de pantalla.

# 3. Auditoría de Capital Boss: lo que existe y lo que falta

Fuentes del código: [R1–R11]. El inventario del árbol confirma 5 sectores operativos, 3 holdings legacy y pruebas específicas de los bloques 3A y 3B. El roadmap marca 3.0, 3A y 3B completados y 3C pendiente. No confundir documentación con resultados ejecutados.

| Sector presente | Coste de apertura | Mecánicas comprobadas en configuración / archivos | Brecha de diseño |
|---|---:|---|---|
| Cafetería | $1.500 | Hasta 12 sucursales, 2 baristas/sucursal, 3 desbloqueos de menú, reputación | Se agota demasiado pronto; franquicias y demanda local |
| Estudio de videojuegos | $18.000 | Indie/AA/AAA/mega, personal, reseñas, campañas, parches, DLC, franquicias, archivo de títulos | Más decisiones de lanzamiento, plataformas, géneros, proyectos simultáneos |
| SaaS | $85.000 | 900 suscriptores iniciales, 25 racks, 30 ingenieros, 3 contratos B2B, 6 módulos, CEO con 5 estrategias | Capacidad de expansión regional, cartera de clientes y diferenciación de productos |
| Fabricante EV | $350.000 | 12 líneas, I+D 10 niveles, 4 modelos | Inventario, diseño de modelos, demanda, marca, cadena de suministro |
| Esports | $1,2M | 5 jugadores, 3 tiers, 4 torneos, 10 niveles de arena | Temporadas, scouting, tácticas, patrocinio y merchandising |

Datos adicionales del código: click inicial $1 y nivel máximo 30; 10 slots; liquidación activa cada segundo, autoguardado cada 10s; precio de mercado cada 15s, ciclos macro cada 5 min, 128 puntos de histórico y máximo 8h de progreso offline predeterminado. Anuncios y analítica son clases Noop (no integraciones funcionales). La documentación indica 18 acciones, 8 criptos y 10 inmuebles; el árbol incluye sus pantallas, bóveda, ranking NPC, prensa, tarjetas y objetos de lujo. No se verificaron individualmente todos los catálogos.

## 3.1 Hallazgos técnicos de máxima prioridad

1. **Fusiones destructivas reales:** `src/engine/sectors/holdings.ts` todavía reúne `consumedIds`, crea una empresa nueva y filtra las originales. Confirmado en código. Sustituir por holding no destructivo; si una partida antigua ya perdió las filiales, conservar su holding legacy en lugar de inventar datos históricos.
2. **Límite de negocios:** `MAX_BUSINESS_SLOTS: 10` y el registro de sectores solo incluye cinco negocios base. Implementar capacidad por rango y conservar capacidad adquirida de saves antiguos. Con 25 sectores diseñados, 25 slots finales son insuficientes para experimentar con duplicados: proponer 5/10/18/30/50 slots, sujetos a rendimiento; permitir franquicias dentro de una entidad sin ocupar slots.
3. **Progreso offline:** la simulación tiene límite de 8h por defecto y opción de `Infinity`; eso impide equiparar 24h offline con 24h activo sin especificar política. Propuesta: renta automática hasta 24h (o límite configurable validado), proyectos y mercado avanzan con calendario simulado definido explícitamente; si se limita el tiempo global, mostrarlo. No saltar eventos por capar historial. Medir sesiones largas en Android y separar progreso, cobro y reloj; jamás recompensar el mismo intervalo dos veces.
4. **Escala financiera y UX:** `decimal.js` usa 40 dígitos significativos, lo cual no es precisión infinita. Definir techo monetario acorde a dos decimales; no convertir saldos a Number. Revisar todas las cantidades y denominadores, serialización, redondeo, P&L, compras MAX y gráficos grandes. Evitar confundir moneda ficticia por mes con realismo empresarial.
5. **SaaS:** ARPU configurado en $6.480 / $15.840 / $34.560 por mes ficticio; 900 suscriptores en Starter equivalen a $8.100/h de ingresos base antes de costes y modificadores. Mostrar MRR separado de beneficio/h y aclarar compresión temporal. Validar que el coste de directivos y sprints no permite multiplicaciones exponenciales.
6. **Videojuegos:** están presentes `MAX_ROYALTY_GAMES=4`, `BASE_ACTIVE_GAMES_LIMIT=2` y archivo detallado 30. Auditar el uso efectivo del límite legacy, no asumir que aún se aplica. Conservar títulos que generan royalties y archivo compacto paginado; usar simulación para ajustar la cola comercial.
7. **Documentación desalineada:** el GDD aún menciona Google Sign-In/Supabase y expansión post-MVP, mientras el roadmap actual y decisiones del proyecto son offline-first. Actualizar fuente única de alcance; no crear servicios vacíos innecesarios. No hay evidencia de tests ejecutados en esta revisión.
8. **Monetización y analítica:** `NoopAdsService` y `NoopAnalyticsService` son explícitos. Integrar adaptadores reales, consentimiento, pruebas de callbacks y recompensas idempotentes, analítica voluntaria y crash reporting; sin banners ni intersticiales iniciales. No vender ni condicionar funcionalidades principales a anuncios.

# 4. Mejoras profundas de los cinco negocios existentes

## Cafetería: convertirla en una franquicia internacional
**Bucle:** elegir zona y segmento (económica, especialidad, premium), decidir menú/precio, dimensionar personal, lanzar promoción, consultar demanda y reinvertir. El flujo de clientes depende de reputación, competencia local, precio y servicio. Las sucursales producen unidades vendidas, no solo multiplicadores. Desbloquear tostadora, proveedores, locales, pedidos online y franquiciados; después controlar países mediante un director regional. Mostrar ventas, margen unitario, horas punta, reseñas y tiempo de retorno. Las franquicias aportan canon y requieren soporte; no garantizan crecimiento infinito. Sinergias con agricultura, logística, hoteles y esports.

## Estudio de videojuegos: convertirlo en una distribuidora creativa
Mantener la implementación 3B. Añadir géneros de estrategia, plataformas, simulación y terror; presupuesto de marketing, público, precio, plataformas (PC/móvil/consola), monetización ficticia premium/free-to-play sin apuestas, fase de pruebas y fecha de lanzamiento. Crear proyectos con asignación de equipo limitada, contratos de publishing, secuelas y licencias. Una mala elección no debe arruinar todo el estudio: puede corregirse con parche, precio o campaña. Integrar IP con cine/streaming, servidores propios y esports. No existe una combinación universalmente perfecta: tendencias cambian, calidad/alcance compiten por presupuesto y reputación se construye con resultados. Gráfica de ventas y catálogo ya presentes; añadir comparación de títulos y franquicias.

## SaaS: construir un grupo tecnológico
Mantener 3B, seis módulos y CEO con presupuesto. Añadir segmentos B2C/B2B, productos independientes (CRM, diseño, educación, analítica), usuarios de prueba, conversión, retención por cohortes, precio, calidad y seguridad; entrada a países y equipos regionales. Incidentes como oportunidades de decisión, no tareas obligatorias cada pocos segundos. Cambiar límites de racks y personal a capacidad por división; el administrador asigna presupuesto, objetivos y políticas. Sinergias con agencia IT, centros de datos, IA, banca y videojuegos. Evitar que una misma mejora multiplique dos veces ARPU y beneficio.

## EV: diseñar una marca de automoción
Permitir nombrar modelos, escoger segmento, batería, autonomía, precio, software y seguridad; producir según pedidos y demanda. Mostrar inventario, margen de contribución, capacidad, reputación y lista de espera. Cambiar entre producción masiva y lujo, vender a flotas, ampliar plantas, investigar tecnología y afrontar retiradas de producto mediante decisiones acotadas. Coches fabricados pueden venderse a NPC o adquirirse como activo de colección sin crear dinero duplicado. Sinergias con minería, chips, logística y movilidad.

## Esports: competición con identidad
Crear temporadas, clasificación, scouting de jugadores con atributos, entrenadores y química, estrategias de juego (agresiva/equilibrada/control), calendario y simulaciones de partidos. Contratos y salarios, cantera, lesiones ficticias no punitivas, rotación y patrocinadores. Mostrar marcador progresivo y resumen, no exigir ver todos los partidos. Merchandising y derechos audiovisuales dependen de afición; la victoria no está garantizada por comprar al jugador más caro. Integración con estudio de juegos, medios y cafetería. Permitir automatizar partidos rutinarios sin perder decisiones tácticas importantes.

# 5. Catálogo integral de 25 negocios para el lanzamiento

Los 20 nuevos sectores se añaden a los cinco anteriores. Los costes e ingresos son **propuestas de calibración**, no mediciones ni precios de Business Empire. El beneficio/h de referencia es objetivo neto estabilizado inicial → expansión madura (excluye premios puntuales, revalorización y anuncios). El escalado no es lineal ni garantizado; probar diferentes semillas. Usar precios existentes de los cinco sectores hasta calibrar. Cada ficha define decisión, recompensa, progreso y una conexión.

| Nuevo sector (ID propuesto) | Apertura | Objetivo neto/h inicial → maduro | Tipo de juego |
|---|---:|---|---|
| Reventa y restauración (`auction_house`) | $3K | $400–1K → $50K–500K eq. | Operaciones |
| Agencia de software (`software_agency`) | $6K | $700–2K → $100K–2M eq. | Proyectos |
| E-commerce (`commerce_brand`) | $10K | $1–3K → $100K–2M | Inventario |
| Movilidad inteligente (`urban_mobility`) | $25K | $2–6K → $500K–5M | Flota |
| Cadena gastronómica (`restaurant_group`) | $40K | $3–9K → $500K–8M | Operación |
| Moda (`fashion_house`) | $70K | $5–15K → $1–20M | Producto creativo |
| Logística (`logistics_network`) | $120K | $8–25K → $2–30M | Red y contratos |
| Productora audiovisual (`cinema_streaming`) | $250K | $15–50K → $3–60M eq. | Producción |
| Promotora inmobiliaria (`property_developer`) | $400K | $20–75K → $5–80M eq. | Proyectos |
| Cadena hotelera (`hotel_group`) | $750K | $40–120K → $8–100M | Gestión |
| Club deportivo (`sports_franchise`) | $1,5M | $60–180K → $5–100M eq. | Competición |
| Agricultura y alimentación (`agri_food`) | $2M | $80–250K → $8–150M | Cadena |
| Energía (`energy_grid`) | $3M | $120–400K → $15–250M | Infraestructura |
| Aerolínea global (`global_airline`) | $5M | $200–650K → $30–500M | Red |
| Neobanco (`neobank`) | $8M | $250K–1M → $40–800M | Finanzas |
| Red social (`social_network`) | $12M | $400K–1,5M → $50M–1B | Audiencia |
| Laboratorio IA (`ai_lab`) | $25M | $700K–3M → $80M–2B | I+D |
| Fabricación de chips (`chip_foundry`) | $60M | $2–6M → $150M–3B | Industria |
| Corporación aeroespacial (`aerospace_corp`) | $150M | $5–15M → $300M–5B | Misiones |
| Fondo de capital riesgo (`venture_fund`) | $250M | Variable; $5–25M → $0,5–8B eq. | Cartera y salidas |

Los rangos no deben bloquear la compra por confundir patrimonio y efectivo. Rango irreversible + saldo suficiente + requisitos reales; reescalar aperturas y objetivos tras simular. `eq.` significa beneficio medio por ciclo, no ingresos constantes. Si las metas maduras hacen irrelevantes los sectores iniciales, elevar su techo a través de franquicias, divisiones y sinergias reales en vez de multiplicadores gratuitos.

## 5.1 Reventa y restauración: el negocio para jugar desde el primer día
Mercado de 6–12 ofertas rotativas con fotos propias, estado, demanda, coste de inspección y tasación aproximada. Comenzar con electrónicos, bicicletas y coches modestos; desbloquear arte, coches clásicos y lujo. Comprar directamente o presentar una oferta, elegir qué reparar, precio y plazo de venta. Una restauración perfecta puede ser antieconómica. Un vendedor automatizado liquida lotes dentro de margen mínimo. Recompensa: margen realizado, historial y colección de piezas raras. Pérdidas limitadas al capital voluntariamente comprometido. No usar cajas de pago aleatorias. Conecta con EV, logística y colecciones.

## 5.2 Agencia de software: una bolsa de contratos
Ofertas con presupuesto, plazo, calidad, penalización y requisitos técnicos. Elegir equipos con especialistas, estimar dificultad, hacer prototipo, QA, entregar y cobrar por hitos. Cliente puede ofrecer mantenimiento recurrente o más contratos. Contratar equipos completos, formación y director de proyectos; cola automática según margen, plazo y capacidad. Recompensa: reputación, cartera y clientes recurrentes. Ejemplo: contrato $20K, costes esperados $12K, riesgo de revisión; el jugador elige pagar QA o aceptar menor margen esperado por calidad. Diferente de SaaS y estudio de juegos. Provee software a otras empresas.

## 5.3 E-commerce: crear una marca de productos
Elegir nicho, proveedor, inventario, precio, canal y presupuesto. Simular visitas × conversión × unidades disponibles, coste de adquisición y devoluciones. Una campaña exitosa puede agotar inventario y perder ventas; exceso de stock inmoviliza efectivo. Desbloquear almacenes y países, marca propia y mayoristas. Director de compras repone según objetivos. Conecta con logística, moda, agencia y redes sociales. No modelar anuncios reales ni plataformas de terceros por nombre.

## 5.4 Movilidad inteligente: de un coche a una red urbana
Comenzar con flota pequeña, elegir clase, ciudad y zona, precio por trayecto, horario y carga. Demanda depende de eventos, densidad y competencia. Comprar vehículos en lotes, asignación automática, leasing y mantenimiento con depreciación suave. Añadir vehículos eléctricos y suscripción corporativa. Mostrar mapa esquemático de distritos, ocupación, coste/km y margen por coche. Conecta con EV, energía, hoteles y logística. No copiar las seis clases y tablas de Business Empire.

## 5.5 Gastronomía: restaurante a grupo de franquicias
Elegir concepto (rápido, familiar, alta cocina), menú y precios; equilibrar personal, stock perecedero y capacidad. Críticas y eventos elevan demanda; promociones sacrifican margen para ganar clientes. Expandir cocinas centrales, delivery, locales y franquicias. Diferente de cafetería por recetas, desperdicio, reservas y ticket medio. Conecta con agricultura, logística y hoteles.

## 5.6 Moda: diseño con tendencias que cambian
Diseñar colección con estilo, material, calidad, público, precio, cantidades y campaña. El periódico aporta señales incompletas de demanda y competencia; no existe una combinación secreta fija. Producir prototipos, probar preventa, lanzar, ajustar inventario y liquidar sobrantes. Colecciones tienen ciclo de vida, reputación y posibilidad de reedición. Elegir fast fashion ficticio o lujo con menor volumen y margen alto. Conecta con e-commerce, medios y logística. Diferenciador frente a colecciones de ocho horas de la referencia: investigación de demanda, fabricación y ciclo de inventario, sin obligación de conectarse a una hora concreta.

## 5.7 Logística: construir una red de suministro
Mapa de ciudades, depósitos y rutas; contratos con carga, plazo, distancia, remuneración y penalizaciones acotadas. Asignar flota de furgonetas, camiones y trenes de carga, optimizar ocupación y costes; elegir propio o subcontratado. Comprar en lotes, consolidar envíos, priorizar contratos. Automatizar rutas y mantenimiento. Las empresas propias consumen capacidad real; cobrar internamente no genera nuevo dinero consolidado. Conecta con todos los sectores físicos.

## 5.8 Cine y streaming: construir un universo narrativo
Producir películas o series eligiendo género, elenco ficticio, director, guion, presupuesto y distribución. Taquilla con estreno, reseñas y cola comercial; vender licencia a NPC o incorporar catálogo propio. Streaming obtiene suscriptores por catálogo, precio, exclusivas y calidad; licencias se amortizan y títulos pierden relevancia. Crear franquicias que pueden adaptar juegos. Gestionar calendario de estrenos; automatizar producción rutinaria, conservar decisiones creativas. Evitar duplicar ingresos de la misma licencia dentro del grupo.

## 5.9 Promotora inmobiliaria: modificar tu ciudad
Elegir terreno, uso (residencial, oficinas, comercio, hotel, industrial), materiales, contratista y financiación ficticia. Fases de obra visibles, contingencias acotadas, coste y plazo estimados. Vender por beneficio puntual o mantener en cartera con alquiler; las propiedades construidas alimentan módulo de inmuebles actual. Expandir distritos y proyectos emblemáticos. Interfaz de parcelas SVG y skyline, no mundo 3D. Conecta con energía, hoteles y logística. Evitar valor doble durante transición obra → propiedad.

## 5.10 Hotel: gestionar ocupación y experiencias
Elegir ubicación, habitaciones, segmento, precio, servicios y plantilla. Temporadas, congresos y eventos elevan demanda; reputación y competencia modifican ocupación. Calcular ADR, ocupación, RevPAR (ingresos por habitación disponible) y beneficio neto, explicados en interfaz. Crear paquetes con aerolínea y restaurante; franquiciar hoteles, organizar eventos y delegar tarifas. A diferencia del hotel poco interactivo descrito por jugadores de Business Empire, cada propiedad tiene decisiones y perfil de demanda propio.

## 5.11 Club deportivo: gestión de temporadas
Un motor de ligas admite fútbol, baloncesto, béisbol y hockey como modalidades configurables. Cada una tiene tamaño de plantilla, posiciones, calendario y tácticas propios. Fichajes, cantera, entrenamiento, tácticas, entradas, derechos y patrocinadores. Simular partidos con atributos y eventos reproducibles; resultados, tabla y trofeos persisten. Presupuestos salariales y ventanas de fichajes; sin apuestas. Esports reutiliza calendario/competición pero no sus reglas deportivas. Conecta con medios, merchandising y hoteles.

## 5.12 Agricultura y alimentación: cadena productiva
Seleccionar cultivos, región, maquinaria, riego y personal. Rendimiento depende de temporada, suelo y clima simulado, con rangos conocidos. Cosechar, transformar y vender al mercado o abastecer cafeterías/restaurantes. Desbloquear invernaderos, plantas de procesado y distribución. Elegir contratos estables o venta spot. Automatizar cosechas y logística; usar stocks agregados, no entidades por fruta. Conecta con energía y comercio.

## 5.13 Energía: red de generación y contratos
Seleccionar solar, eólica, gas y otras fuentes ficticias, cada una con coste, capacidad, disponibilidad y mantenimiento. Construir instalaciones, almacenamiento, contratos de suministro y eventualmente extracción/refino abstractos. Demanda variable por región e industria; gestionar reservas, precio spot y contratos fijos. Transición energética modifica demanda y costes, nunca ofrece una inversión sin riesgo. Conecta con EV, chips, centros de datos y agricultura.

## 5.14 Aerolínea: campaña mundial
Incorporar 6 regiones del plan actual, ampliables a 8 con África y Oceanía; 60 rutas generadas por catálogo propio con requisitos coherentes, no replicar 222 rutas de la referencia. Empezar por transporte regional, desbloquear intercontinental; operar pasajeros o carga, low cost o premium. Cuatro clases de avión, costes y alcance, ocupación, precio, mantenimiento y licencias. Vista de red con filtros, asignar/liberar flota y compra múltiple; ruta produce según demanda y capacidad. Director de operaciones mantiene flota con presupuesto y suelo de eficiencia. Sinergias con hotel, logística y energía. Objetivo de completar regiones sin exigir todas para comprar rutas internacionales interesantes.

## 5.15 Neobanco: prestar sin confundir depósitos con riqueza
Elegir tipos de interés, segmento de clientes, reserva, criterios de crédito y plazo. Captar depósitos como deuda del banco, originar préstamos como activo y cobrar interés neto de impagos, costes y financiación. Balance contable explícito: activos = pasivos + patrimonio. Exposición máxima por segmento, vencimientos, estrés de liquidez, reputación y decisiones regulatorias ficticias. Ante problemas, ajustar crédito o inyectar capital voluntariamente; no crear dinero al captar depósitos. Añadir tarjetas, servicios a empresas y comisiones transparentes. Conecta con SaaS, fondos y empresas del jugador (transferencias internas eliminadas en consolidación).

## 5.16 Red social: construir una comunidad virtual
Elegir público y formato (vídeo, fotografía, comunidades, profesional), recomendaciones, moderación, creador de contenidos y publicidad ficticia. Crecimiento por adquisición, retención y actividad, con equilibrio entre monetización y satisfacción. Más anuncios puede reducir usuarios y reputación. Lanzar funciones, gestionar infraestructura y acuerdos con creadores. Monetizar suscripciones o publicidad simulada; sin diseñar manipulación de usuarios reales. Conecta con SaaS, cine, moda y esports.

## 5.17 Laboratorio de IA: competencia tecnológica
Diseñar proyectos de investigación ficticios por dominio (texto, visión, audio, agentes), asignar investigadores, GPU y datos abstractos, elegir coste, latencia, calidad y despliegue. Cada proyecto requiere presupuesto/tiempo y obtiene benchmark sintético reproducible; elegir lanzar modelo pequeño barato o grande potente. Contratos API, licencias y clientes; coste de inferencia proporcional a uso, depreciación por competencia. No llamar modelos reales ni pagar tokens durante gameplay. Conecta con chips, energía, SaaS y agencia.

## 5.18 Fabricante de chips: industria de alto capital
Diseñar familias de chips (consumo, servidores, IA, automoción), proceso, capacidad, rendimiento de fabricación y consumo energético. Elegir fabricar internamente o subcontratar, reservar capacidad, gestionar defectos, inventario y contratos. Investigación tecnológica con resultados acotados, no mejoras ilimitadas. Construir plantas y abastecer clientes externos o empresas propias con contabilización correcta. Conecta con EV, IA y energía.

## 5.19 Aeroespacial: misiones y constelaciones
Diseñar cohetes ficticios con carga, coste y fiabilidad; probar, fabricar, asignar lanzamientos y recuperar etapas. Elegir contrato comercial, científico o comunicaciones; resultados sembrados con riesgos mostrados. Satélites agregados por órbita (LEO/MEO/GEO), cobertura, depreciación y servicio recurrente. Campaña de hitos: estación, luna, exploración y minería ficticia. Misiones con fases visibles y opciones de recuperación; delegar lanzamientos repetitivos. Conecta con chips, IA, energía, logística y red de comunicaciones. No replicar marcas reales ni diseños técnicos sensibles: todo es abstracto y ficticio.

## 5.20 Capital riesgo: construir empresas, no solo comprar acciones
Mercado de startups NPC, evaluación de producto, equipo, mercado, caja y riesgo. Invertir en rondas por porcentaje, negociar, acompañar hitos, decidir nuevas rondas, adquisición o salida a bolsa. Ingresos por dividendos y salidas realmente realizadas, no valorización instantánea contabilizada como efectivo. Diversificación, plazos largos, pérdidas acotadas a inversión comprometida. Permite adquirir empresas ficticias para incorporarlas a holdings. Conecta con neobanco, SaaS, IA, cine y videojuegos.

# 6. Mecánica principal diferenciadora: Capital World

Un único mundo económico simulado en el dispositivo donde las empresas no son islas. El jugador empieza con un distrito, después accede a ciudades, países y finalmente un mercado global. Las ubicaciones son regiones ficticias configuradas; no se necesita mapa 3D ni red. Cada región contiene demanda por sector, salarios, energía, fiscalidad ficticia, competencia, logística y poder adquisitivo. El periódico explica cambios. Cada sector puede expandirse a nuevas regiones, abastecer a otro y competir por cuota de mercado.

## 6.1 La cadena de valor como sistema real
Agricultura → procesado → logística → comercio/restaurante; energía → chips → IA → SaaS; EV → movilidad → turismo; videojuegos → cine → red social → esports. Contratos internos reservan capacidad, aplican precios de transferencia y ahorros solo cuando existe suministro. Los ingresos internos se cancelan en consolidación; los costes externos evitados sí pueden aumentar el beneficio. Si la capacidad no basta se compra el resto al mercado. No simular físicamente cada objeto: flujos por periodo, cantidades agregadas y reglas de asignación. Mostrar diagrama de conexiones con valor de ahorro real y cuellos de botella.

## 6.2 Sala del consejo (Executive HQ)
Dashboard de grupo: efectivo libre, beneficio/h, costes, deuda, rendimiento por sector, capacidad infrautilizada, contratos, próximos lanzamientos y alertas accionables. Cada director tiene estrategia, presupuesto máximo, reserva mínima y acciones autorizadas. El jugador puede aceptar oportunidades, automatizar compras dentro de reglas, nombrar ejecutivos por división y consolidar varias empresas. El CEO no debe elegir una solución perfecta universal. Un botón de revisión global permite resolver tareas rutinarias sin abrir 25 pantallas.

## 6.3 Competidores, mercado de adquisiciones e IPO
Crear 30–60 competidores NPC agregados por sector y región, con estrategias y cuota de mercado. Actualizar en ticks económicos definidos, no por render. Compiten por clientes y contratos; pueden expandirse, perder cuota o ofrecer venta. Adquisición: evaluar valoración, deuda, sinergia, precio y financiación; compra en efectivo o participación, sin duplicar valor. IPO: vender una parte del capital de una empresa propia, recibir fondos de compradores externos, perder porcentaje de propiedad y gestionar expectativas. El patrimonio personal cuenta únicamente la participación propia; las filiales conservan historial. No introducir contrapartes reales.

# 7. Mejoras transversales de jugabilidad

| Sistema | Implementación propuesta |
|---|---|
| Inicio | Clicker breve, tutorial interactivo, tres rutas iniciales (cafetería, reventa, agencia) y primer ingreso pasivo visible; metas de 2–5 min orientativas |
| Progresión | Rangos irreversibles, logros por estrategia, licencias y prestigio de marca; objetivos por sector y no exclusivamente fortuna |
| Misiones | Contratos locales, hitos de producto, desafíos opcionales con condiciones claras; sin caducidad que castigue ausencia |
| Noticias | Tendencias, señales de demanda, riesgos, explicación de impacto y decisiones; evitar alertas que interrumpan sin motivo |
| Dinero | Balance, flujo de caja, patrimonio neto, deuda, valoración; desglose de origen y evolución, previsión y rendimiento ajustado a costes |
| Finanzas | Créditos ficticios con vencimiento, bonos, fondos y órdenes limitadas simuladas, dividendos, P&L realizado/no realizado, filtros y alertas opcionales |
| Inmuebles | Ocupación, rentas, reforma, propiedad construida, regiones, gestión delegada; sin duplicar activos |
| Bóveda | Mantener v2, historial y cuadrícula; comparar coste base con precio, capacidad y venta neta; platino legacy verificable |
| Colecciones | Subastas, museo privado, exposiciones, tasación y álbum de colección; gastos de lujo como aspiración, no multiplicadores obligatorios |
| Rivalidad | Ranking NPC por patrimonio, impacto y calidad de empresa, metas de temporada local sin reinicio forzado; desafíos con semillas compartibles |
| UX | Mantener cinco pestañas reconocibles, búsqueda, filtros, ordenar, acciones rápidas, favoritos, compra en lote, resumen de retorno y accesibilidad |
| Sesión offline | Resumen por empresa, proyectos finalizados, cambios de mercado, acciones de director; cobro base automático, duplicación opcional sin perjuicio por rechazarla |
| Personalización | Nombre, logo configurable por formas/colores, sede, marca de productos y tarjetas compartibles sin incluir datos privados |
| Monetización | Recompensados optativos con beneficios limitados y sin bloquear progreso, pruebas de frecuencia y privacidad; evitar anuncios después de cada compra |
| Idiomas | Inglés y español desde inicio, añadir portugués brasileño, francés, alemán e indonesio con revisión humana antes de lanzamiento si se incluyen |
| Accesibilidad | Tamaños de letra, contraste, reducir animaciones, no depender del color, haptics/audio opcionales, localización de cifras grandes |

# 8. Balance: cómo mantener 25 negocios interesantes

Separar ganancias recurrentes de ganancias por proyecto y valoración patrimonial. Para cada negocio calcular margen, inversión total, retorno, minutos de interacción y volatilidad. El retorno relativo puede ser mejor para sectores activos, pero los pasivos deben compensar tiempo y estabilidad. Ningún sector debe dominar simultáneamente rentabilidad, riesgo, capital inicial y tiempo de gestión. Establecer techos de mercado regional y costes marginales crecientes; las franquicias amplían el mercado a cambio de inversión.

Propuestas de objetivos a comprobar, no garantías: primer negocio 2–5 min, primeras decisiones significativas en los primeros 10 min, rango 2 durante primeras sesiones, acceso a sectores medios en días, proyectos espaciales en semanas de juego voluntario. No fijar duraciones finales hasta simular. Mantener el progreso interesante al llegar a $1B y $1T mediante cuota de mercado, reputación, trofeos, propiedad intelectual, ciudades, contratos y megaproyectos. Evitar que el objetivo se reduzca a una fortuna absurda.

Simular estrategias activas (10–20 min/día, más sesiones voluntarias), pasivas, diversificadas y concentradas con varias semillas, 1/7/30/90/365 días; percentiles de patrimonio, payback, variación, insolvencias, número de acciones y sectores dominantes. Las comparaciones deben usar el mismo tiempo y reglas offline. Las simulaciones verifican matemáticas; solo jugadores humanos confirman diversión. Probar también el extremo de 50 empresas, múltiples contratos, 1000 títulos archivados, saltos de reloj, cambios de idioma, cierres forzados y reinicio durante una recompensa.

# 9. Arquitectura y ejecución antes del lanzamiento

No cambiar Expo/React Native ni introducir backend obligatorio. Conservar motor puro TypeScript, SQLite, `MoneyDecimal`, PRNG por dominio, Zustand e internacionalización. La arquitectura modular existente es un buen punto de partida. En vez de 25 motores aislados crear servicios puros reutilizables para: proyectos por fases, inventario, redes/flotas, producto y demanda, competiciones, contratos, financiación, empleados/directivos, activos y holdings. Adaptadores sectoriales aplican reglas específicas. Los estados de dominio son discriminados y versionados; evitar almacenar métricas derivadas duplicadas. Separar simulación autoritativa de selectores/UI; utilizar granularidad de eventos/ticks y límites de memoria. Incorporar migración de cada versión, respaldo antes de importar y recuperación sin sobrescritura silenciosa.

| Orden de ejecución | Entregable previo al lanzamiento |
|---|---|
| A — Núcleo | Confirmar tests y benchmarks actuales; corregir fusiones destructivas, ranks/slots, reloj/offline, contabilidad y documentación |
| B — Negocios iniciales | Reventa, agencia, e-commerce, movilidad, gastronomía; franquicias de cafetería |
| C — Motor de producto y competición | Moda, EV mejorado, juegos y esports ampliados, cine/streaming y deportes |
| D — Redes y territorio | Logística, construcción, hotel, agricultura, energía y aerolínea; mapas y contratos |
| E — Finanzas y tecnología | Neobanco, red social, laboratorio IA, chips, capital riesgo, aeroespacial |
| F — Capital World | Competidores, expansión regional, cadenas reales, holdings, adquisiciones, IPO, sala del consejo |
| G — Producto acabado | Inversiones/colecciones, objetivos, tutorial, gráficos, audio, localización, anuncios optativos, privacidad, exportar/importar UI, telemetría y builds |
| H — Verificación completa | Simulaciones, regresiones, rendimiento Android, pruebas humanas del catálogo completo, beta de distribución y lanzamiento |

Todas las fases son alcance de lanzamiento; ninguna queda designada post-beta. El orden permite integrar sin reescritura masiva. Si una funcionalidad no cumple calidad o rompe la economía, corregirla antes de publicar; no prometer fechas. No modificar código como parte de esta investigación.

## Criterios de aceptación para cada sector
- Comprar, renombrar, gestionar, mejorar, vender y migrar sin errores ni pérdida de partida.
- Una decisión estratégica con al menos dos opciones útiles, un ciclo activo, una vía de progreso pasivo, una meta visual y una conexión con otros sectores.
- Cálculo de ingresos/gastos/valoración verificable; recursos y contratos no duplicados; costes validados antes de ejecutar; ninguna moneda negativa involuntaria.
- Resultados coherentes con diferentes particiones temporales dentro de la política offline; RNG no depende de la interfaz; timers y eventos ordenados; transacciones idempotentes.
- Pruebas de límites, falta de dinero, cancelación, cambio de reloj, migración, estados extremos, test de UI y traducciones.
- Selectores puros y rendimiento comprobado con 50 entidades en dispositivo Android representativo.
- No afirmar que está listo por pasar TypeScript: Jest, lint, regresión, pruebas en dispositivo y análisis de balance; resultados y commits documentados.

# 10. Instrucción para Google Antigravity

Lee este documento y contrástalo con `main` y con el estado local actual. Nuestro objetivo ya no es posponer sectores para una actualización posterior: construir el catálogo completo de 25 sectores (5 actuales + 20 nuevos), Capital World y las mejoras transversales antes del lanzamiento. Conserva lo que funciona; no reescribas el motor sin necesidad. Identifica los contratos, modelos y módulos compartidos; divide la implementación en fases A–H, con una matriz de dependencias, migraciones y criterios de aceptación. Los números de balance son hipótesis, no valores fijos. No copiar recursos, textos, marcas ni tablas de la competencia. Verifica los hallazgos de la auditoría en tu repositorio y ejecuta los tests actuales. Propón un plan técnico y de diseño por negocio, con flujos de UI, estados, fórmulas, eventos y tests. Empieza por los fundamentos que condicionan todos los sectores: holdings no destructivos, ranks/slots, simulación temporal, contabilidad consolidada y contratos compartidos. No añadas un servidor obligatorio. No declares completado nada que no puedas verificar. Mantén documentación y commits separados. La beta será una prueba del producto completo, no un motivo para eliminar contenido de este alcance.

# 11. Referencias y trazabilidad

Consulta: 4 de diciembre de 2026. Las páginas wiki son comunitarias, no documentación oficial de balance, y las discusiones son experiencias individuales. Los enlaces permiten repetir la comprobación; los detalles no publicados (tablas completas de hotel/blockchain, versiones exactas de cada cifra, fórmulas internas, datos de retención) quedan pendientes de contrastar jugando la versión actual. No se ha utilizado el código propietario de Business Empire.

- [1] [Google Play, ficha oficial](https://play.google.com/store/apps/details?id=com.ttterbagames.businesssimulator): género, juego offline, inversiones y reseñas.
- [2] [AppsXray, ficha Android](https://appsxray.com/app/com.ttterbagames.businesssimulator): versión y actualización de noviembre de 2026, fuente externa.
- [3] [Business Empire Wiki, índice Business](https://businessempire.fandom.com/wiki/Business): catálogo histórico.
- [4] [Canal Business Empire, anuncio 1.25](https://t.me/s/businessempire_tg/730), [App Store, historial](https://apps.apple.com/us/app/business-empire-richman/id6451208928), [Apptopia, changelog](https://apptopia.com/google-play/app/com.ttterbagames.businesssimulator/about): ampliaciones y cambios de mecánicas.
- [5] [Wiki: Shop](https://businessempire.fandom.com/wiki/Shop).
- [6] [Wiki: Clothing Brand](https://businessempire.fandom.com/wiki/Clothing_Brand).
- [7] [Wiki: Factory](https://businessempire.fandom.com/wiki/Factory).
- [8] [Wiki: Taxi Company](https://businessempire.fandom.com/wiki/Taxi_Company).
- [9] [Wiki: Shipping Company](https://businessempire.fandom.com/wiki/Shipping_Company).
- [10] [Wiki: Construction Company](https://businessempire.fandom.com/wiki/Construction_Company), [cálculos comunitarios de construcción (2023)](https://www.reddit.com/r/BusinessEmpireRichman/comments/1610q11).
- [11] [Wiki: Car Dealership](https://businessempire.fandom.com/wiki/Car_Dealership).
- [12] [Wiki: Business Mergers](https://businessempire.fandom.com/wiki/Business_Mergers), [guías del canal](https://t.me/s/businessempire_tg?before=488).
- [13] [Wiki: IT Company](https://businessempire.fandom.com/wiki/IT_Company).
- [14] [Wiki: Bank](https://businessempire.fandom.com/wiki/Bank).
- [15] [Gaming Route, tasas bancarias](https://gamingroute.com/business-empire-richman-bank-settings/).
- [16] [Wiki: Football Club](https://businessempire.fandom.com/wiki/Football_Club).
- [17] [Wiki: Basketball Club](https://businessempire.fandom.com/wiki/Basketball_Club).
- [18] [Wiki: Oil and Gas Company](https://businessempire.fandom.com/wiki/Oil_and_Gas_Company).
- [19] [Wiki: Airlines](https://businessempire.fandom.com/wiki/Airlines).
- [20] [Reddit: estrategias actuales, 27/11/2026](https://www.reddit.com/r/BusinessEmpireRichman/comments/1y6pe5d/new_here_any_advice_as_a_beginner/), [aerolínea, noviembre 2026](https://www.reddit.com/r/BusinessEmpireRichman/comments/1xvd84p/is_opening_an_airline_worth_it/), [negocios activos y pasivos](https://www.reddit.com/r/BusinessEmpireRichman/comments/1thkhtf/help/).
- [21] [Reddit: moda para jugadores activos](https://www.reddit.com/r/BusinessEmpireRichman/comments/1q8ww1x/there_is_one_best_company_for_active_players/), [picos de ingresos hipotéticos](https://www.reddit.com/r/BusinessEmpireRichman/comments/1rl27f9/max_money_per_hour/).
- [22] [Reddit: hotel](https://www.reddit.com/r/BusinessEmpireRichman/comments/1sprl4o/do_hotels_suck/), [blockchain](https://www.reddit.com/r/BusinessEmpireRichman/comments/1mnrbhd), [peticiones de mejoras](https://www.reddit.com/r/BusinessEmpireRichman/comments/1n35v1z).
- [23] [Wiki: Insignias](https://businessempire.fandom.com/wiki/Insignias), [Central Bank](https://businessempire.fandom.com/wiki/Central_Bank), [Real State](https://businessempire.fandom.com/wiki/Real_State).
- [24] [App Store Irlanda, reseñas de escalabilidad](https://apps.apple.com/ie/app/business-empire-richman/id6451208928), [App Store EE. UU., reseñas](https://apps.apple.com/us/app/business-empire-richman/id6451208928).

Repositorio de Capital Boss (referencias ancladas al commit revisado):

- [R1] [Roadmap](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/docs/ROADMAP.md).
- [R2] [GDD](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/docs/GAME_DESIGN_DOCUMENT.md).
- [R3] [Configuración de negocios](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/config/businesses.ts).
- [R4] [Configuración económica](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/config/economy.ts).
- [R5] [Registro de sectores](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/engine/sectors/registry.ts).
- [R6] [Holdings](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/engine/sectors/holdings.ts).
- [R7] [Simulación](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/engine/simulation.ts).
- [R8] [MoneyDecimal](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/engine/money.ts).
- [R9] [Ciclo de juego](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/hooks/useGameLoop.ts).
- [R10] [AdsService](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/services/ads.ts).
- [R11] [AnalyticsService](https://github.com/huguittodev/capital_boss/blob/85e7d14c956e37b884216b2a7e0e1000a07f2404/src/services/analytics.ts).
