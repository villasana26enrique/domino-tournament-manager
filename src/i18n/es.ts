import type { Translations } from './en.js';

export const es: Translations = {
  app: {
    title: 'Domino Tournament Manager',
    subtitle: 'Torneos de dominó en minutos',
    homeNav: 'Inicio',
    modalitiesNav: 'Modalidades y reglamentos',
    modalitiesShortNav: 'Reglas',
    closeAlert: 'Cerrar aviso',
    unexpectedError: 'Ocurrió un error inesperado.',
    installApp: 'Instalar app',
    getPro: 'Hazte Pro ($10)',
    proActive: 'Pro',
    switchToLight: 'Cambiar a modo claro',
    switchToDark: 'Cambiar a modo oscuro',
    footerAbout: 'Acerca de',
    footerGuide: 'Guía de torneos',
    footerLicense: 'Todos los derechos reservados'
  },
  home: {
    heroTitle: 'Organiza tu torneo de dominó en minutos',
    heroDescription:
      'Arma mesas parejas, lleva el reloj y controla las rondas sin papel.',
    tournamentNameLabel: 'Nombre del torneo',
    tournamentNamePlaceholder: 'Ej. Copa Vecinos del Sábado',
    modalityLabel: 'Modalidad del torneo',
    modalityIndividual: 'Individual',
    modalityFixedPairs: 'Por parejas',
    pairFormationLabel: 'Formación de parejas',
    pairFormationManual: 'Parejas predefinidas',
    pairFormationRandom: 'Sorteo aleatorio al inicio',
    modalityBadgeFixedPairs: 'Parejas fijas',
    modalityBadgeIndividual: 'Individual',
    pairsCount: (n: number) => `${n} ${n === 1 ? 'pareja' : 'parejas'}`,
    formatFixedPairsRoundRobin: 'Todos contra todos',
    formatFixedPairsSwiss: 'Sistema suizo',
    completedMetaFixedPairs: (pairs: number, turns: number) =>
      `${pairs} parejas · ${turns} ${turns === 1 ? 'turno' : 'turnos'}`,
    championPairInline: (name: string) => `Pareja campeona: ${name}`,
    duplicateActiveNameError:
      'Ya existe un torneo activo o en borrador con ese nombre. Elige uno diferente.',
    createButton: 'Crear torneo',
    activeSectionTitle: 'Torneos activos y borradores',
    recordSingular: 'registro',
    recordPlural: 'registros',
    emptyTitle: 'Todavía no hay torneos creados',
    emptyDescription:
      'Escribe un nombre arriba y presiona “Crear torneo” para registrar a los participantes.',
    participantsCount: (n: number) => `${n} participantes`,
    formatIndividualSwiss: 'Sistema suizo',
    formatRounds: 'Por rondas',
    formatElimination: 'Clasificatoria + Eliminaciones',
    deleteAria: (name: string) => `Eliminar ${name}`,
    deleteButton: 'Eliminar',
    continueTournament: 'Continuar torneo',
    openDraft: 'Abrir',
    completedSectionTitle: 'Historial finalizado',
    completedMeta: (players: number, rounds: number) => `${players} jugadores · ${rounds} rondas`,
    viewSummary: 'Ver resumen',
    sidebarModalitiesTitle: 'Modalidades y reglamentos',
    sidebarModalitiesDesc:
      'Consulta cómo funcionan los torneos Por rondas (solo múltiplos de 4 sin descansos) y Clasificatoria con eliminaciones hasta la Final, además de reglas de tiempo y desempates.',
    viewModalitiesButton: 'Ver modalidades y reglamentos',
    sidebarBackupTitle: 'Copia de respaldo',
    sidebarBackupDesc:
      'Guarda una copia de respaldo de tus torneos o llévalos a otro teléfono o computadora.',
    backupButton: 'Copia de respaldo',
    sidebarTimeRuleTitle: 'Regla de cierre por tiempo',
    sidebarTimeRuleDesc:
      'Al agotarse los 25 minutos, se culmina únicamente la mano en curso y se anotan los puntos exactos. Si hay igualdad, queda registrada como empate (sin muerte súbita).',
    sidebarProTitle: 'Edición Pro — $10 pago único',
    sidebarProDesc:
      'Organiza torneos de 17+ jugadores, personaliza la TV y PDFs con tu club y exporta tarjetas PNG para WhatsApp.',
    sidebarProButton: 'Desbloquear Pro / Activar clave',
    sidebarBrandingTitle: 'Marca del Club y Licencia Pro',
    sidebarBrandingDesc:
      'Tu licencia Pro está activa en este equipo. Personaliza el nombre y logo para TV y PDFs.',
    sidebarBrandingButton: 'Gestionar Pro y Marca',
    status: {
      draft: 'Borrador',
      ready: 'Listo',
      in_progress: 'En curso',
      completed: 'Finalizado',
      cancelled: 'Cancelado'
    }
  },
  registration: {
    backHome: 'Volver al inicio',
    title: 'Participantes',
    tournamentLabel: 'Torneo:',
    generateButton: 'Continuar',
    registeredSingular: 'jugador',
    registeredPlural: 'jugadores',
    tablesCount: (n: number) => `${n} ${n === 1 ? 'mesa' : 'mesas'}`,
    needMorePlayers: (missing: number) =>
      `Faltan ${missing} jugadores para 1 mesa (mínimo 4).`,
    multipleOf4Banner: 'Listo: mesas completas sin descansos.',
    singleNameLabel: 'Nombre del jugador',
    singleNamePlaceholder: 'Ej. Enrique Villasana',
    addPlayerButton: 'Agregar',
    bulkToggleLabel: 'Pegar lista',
    bulkLabel: 'Pegar lista de jugadores',
    bulkHint: '1 nombre por línea',
    bulkPlaceholder: 'Carlos\nMaría\nJosé\nAna',
    addListButton: 'Agregar lista',
    sampleToggleLabel: 'Jugadores de prueba',
    quickSampleTitle: 'Jugadores de prueba',
    quickSamplePlayers: (n: number) => `${n} jugadores`,
    rosterTitle: (n: number) => `Lista inscrita (${n})`,
    rosterSearchPlaceholder: 'Buscar por nombre o #número...',
    rosterSearchAria: 'Buscar en la lista',
    rosterSearchNoMatches: 'Sin coincidencias para esa búsqueda.',
    autoNumbering: 'Numeración automática',
    emptyRoster: 'Aún no hay jugadores registrados en este torneo.',
    saveNameAria: 'Guardar nombre',
    editPlayerAria: (name: string) => `Editar ${name}`,
    removePlayerAria: (name: string) => `Retirar ${name}`,
    freeLimitHint: (count: number, max: number) => `Plan gratuito: ${count} / ${max} jugadores`,
    freeLimitReached: (max: number) =>
      `Límite gratuito de ${max} jugadores alcanzado. Activa Pro para 17+ jugadores.`,
    upgradeProShort: 'Activar Pro ($10)',
    proTag: 'Pro',
    fixedPairs: {
      title: 'Parejas',
      modalityLockedBadge: 'Por parejas',
      formationLabel: 'Cómo armar las parejas',
      formationManual: 'Parejas predefinidas',
      formationRandom: 'Sorteo aleatorio',
      needMorePairs: (missing: number) =>
        `Agrega ${missing} ${missing === 1 ? 'pareja más' : 'parejas más'} (mínimo 2).`,
      readyBannerTitle: (pairs: number, matches: number, tables: number) =>
        `${pairs} parejas · ${matches} partidos · ${tables} ${tables === 1 ? 'mesa' : 'mesas'}`,
      readyBannerHintOdd: 'Cantidad impar: descansa 1 pareja por jornada.',
      readyBannerHintEven: 'Todas las parejas juegan sin descansos.',
      player1Label: 'Jugador 1',
      player1Placeholder: 'Ej. José',
      player2Label: 'Jugador 2',
      player2Placeholder: 'Ej. Pedro',
      addPairButton: 'Agregar pareja',
      bulkToggleLabel: 'Pegar lista de parejas',
      bulkLabel: 'Pegar lista de parejas',
      bulkHint: 'Formato: Jugador 1 / Jugador 2',
      bulkPlaceholder: 'José / Pedro\nLuis / Carlos\nMiguel / Ramón',
      addBulkPairsButton: 'Agregar parejas en bloque',
      sampleToggleLabel: 'Parejas de prueba',
      quickSampleTitle: 'Parejas de prueba',
      quickSamplePairs: (n: number) => `${n} parejas`,
      pairsRosterTitle: (n: number) => `Parejas (${n})`,
      emptyPairsRoster: 'Todavía no hay parejas registradas.',
      editPairAria: (name: string) => `Editar pareja ${name}`,
      removePairAria: (name: string) => `Eliminar pareja ${name}`,
      randomNeedEvenHint: (count: number) =>
        count < 4
          ? `Faltan ${4 - count} jugadores (mínimo 4 y cantidad par).`
          : count % 2 !== 0
            ? `${count} jugadores (impar): agrega 1 jugador más.`
            : `${count} jugadores listos para sortear ${count / 2} parejas.`,
      drawPairsButton: 'Sortear parejas',
      redrawPairsButton: 'Repetir sorteo',
      drawSeedHint: (seed: string) => `Sorteo #${seed}`,
      drawnPairsPreviewTitle: (n: number) => `Resultado del sorteo (${n} parejas)`,
      drawnPairsPendingHint: 'Pulsa “Sortear parejas” o pulsa “Continuar”.'
    }
  },
  preview: {
    editParticipants: 'Editar jugadores',
    editPairs: 'Editar parejas',
    title: 'Mesas iniciales',
    subtitlePrefix: 'Torneo:',
    regenerateSeed: 'Reordenar mesas',
    confirmAndStart: 'Comenzar torneo',
    settingsToggleLabel: 'Ajustes del torneo',
    calendarToggleLabel: 'Calendario completo',
    rulesToggleLabel: 'Reglamento oficial',
    formatSectionTitle: 'Formato',
    selectedBadge: 'Seleccionada',
    recommendedBadge: 'Recomendado',
    min4PairsBadge: 'Mín. 4 parejas',
    comingSoonBadge: 'Próximamente',
    requiresMultipleOf4: 'Requiere múltiplo de 4',
    tablesCardLabel: 'Mesas',
    initialTables: 'Mesas iniciales',
    tablesPerTurnLabel: 'Mesas por turno',
    activeAndByes: (active: number, byes: number) =>
      `${active} activos · ${byes} ${byes === 1 ? 'descanso' : 'descansos'}`,
    fixedPairsActiveAndByes: (activePairs: number, byePairs: number) =>
      `${activePairs} parejas en juego · ${byePairs} descansa(n)`,
    totalRounds: 'Rondas totales',
    totalMatchdaysAndMatches: (matches: number) => `${matches} enfrentamientos`,
    swissSummaryDetail: (turns: number, matches: number) => `${turns} turnos · ${matches} partidas`,
    swissRoundsCountLabel: 'Cantidad de jornadas',
    swissRoundsOption: (r: number, recommended: boolean) =>
      `${r} jornadas${recommended ? ' (Recomendado)' : ''}`,
    turnsSummaryValue: (turns: number) => `${turns}`,
    turnsDetailHint: (cycles: number, matches: number) =>
      `${cycles} ${cycles === 1 ? 'jornada' : 'jornadas'} · ${matches} enfrentamientos`,
    roundsAllPlayHint: 'Todos juegan igual (0 descansos)',
    roundsElimHint: 'Hasta Gran Final de 1 partida',
    estimatedDuration: 'Duración estimada',
    minutesPerRound: (mins: number, warnMins?: number) =>
      warnMins ? `${mins} min por ronda · aviso a los ${warnMins} min` : `${mins} min por ronda`,
    matchTarget: 'Meta de partida',
    pointsUnit: (pts: number) => `${pts} pts`,
    uncappedPointsHint: 'Puntos reales sin recorte',
    quickSettings: 'Ajustes rápidos',
    targetScoreLabel: 'Objetivo de puntos',
    pointsOption: (pts: number) => `${pts} puntos`,
    roundDurationLabel: 'Duración de ronda',
    minutesOption: (mins: number) => `${mins} minutos`,
    maxTablesLabel: 'Mesas físicas disponibles',
    maxTablesUnlimited: 'Sin límite (todas simultáneas)',
    maxTablesCustomOption: 'Límite personalizado',
    maxTablesCountLabel: 'Número de mesas físicas',
    maxTablesTurnsHint: (tables: number, turns: number) =>
      `${tables} ${tables === 1 ? 'mesa' : 'mesas'} · ${turns} ${turns === 1 ? 'turno' : 'turnos'} por jornada`,
    maxTablesOption: (n: number) => `${n} ${n === 1 ? 'mesa' : 'mesas'}`,
    finalTieBreakerLabel: 'Desempate final en 1.º puesto',
    tieBreakerSharedTitle: 'Declarar empate en 1.º puesto (título compartido)',
    tieBreakerPlayoff: 'Requerir partida extra / título compartido',
    confirmedPairsTitle: (n: number) => `Parejas fijas confirmadas (${n})`,
    roundRobinCalendarTitle: (turns: number) => `Calendario completo todos contra todos (${turns} turnos)`,
    byePairPrefix: 'Descansa:',
    roundsCountLabel: 'Cantidad de rondas',
    roundsOption: (r: number, recommended: boolean) =>
      `${r} rondas${recommended ? ' (Recomendado)' : ''}`,
    pairingModeLabel: 'Generación de cruces',
    pairingHybrid: 'Híbrido competitivo (Recomendado)',
    pairingFixed: 'Calendario fijo previo',
    eliminationStagesTitle: 'Fases eliminatorias programadas',
    stageMeta: (p: number, t: number, b: number) =>
      `${p} jug. · ${t} ${t === 1 ? 'mesa' : 'mesas'} · ${b > 0 ? `${b} pase libre` : '0 descansos'}`,
    round1PreviewTitle: (stageName: string) => stageName,
    seedLabel: (seed: string) => `Sorteo #${seed}`,
    tableLabel: (n: number) => `Mesa ${n}`,
    pairA: 'Pareja A',
    pairB: 'Pareja B',
    vs: 'VS',
    r1ByesQualifying: 'Pase libre al azar en Clasificatoria 1 (avanzan directo a Ronda 2)',
    r1ByesRegular: 'Descansan en Ronda 1',
    generatedRulesTitle: 'Reglamento oficial generado',
    downloadRulesPdf: 'Descargar reglamento PDF'
  },
  active: {
    leaveHome: 'Salir al inicio',
    startedBadge: 'Torneo iniciado',
    autoSaveBadge: 'Guardado automático',
    roundProgress: (stage: string, cur: number, total: number, target: number) =>
      stage.trim().toLowerCase() === `ronda ${cur}`
        ? `Ronda ${cur} de ${total} · Meta ${target} pts`
        : `${stage} · Ronda ${cur} de ${total} · Meta ${target} pts`,
    projectionButton: 'Modo proyección',
    viewAssignmentsButton: 'Ver asignaciones',
    downloadTableSheetsPdf: 'Descargar PDF de mesas',
    downloadTableSheetsWithCount: (n: number) =>
      `Descargar PDF de mesas (${n} ${n === 1 ? 'hoja' : 'hojas'})`,
    downloadAssignmentsListPdf: 'Listado general PDF',
    assignmentsModalTitle: 'Asignaciones de mesas',
    scopeCurrentTurn: (turn: number, total: number) => `Turno actual (${turn} de ${total})`,
    scopeFullJornada: (cycle: number, totalTables: number) =>
      `Jornada completa (${cycle} · ${totalTables} ${totalTables === 1 ? 'mesa' : 'mesas'})`,
    searchAssignmentsPlaceholder: 'Buscar por nombre, #número, código (12A) o mesa...',
    quickTableFilterPlaceholder: 'Buscar jugador, código (12A) o mesa...',
    noMatchingAssignments: 'Ninguna mesa coincide con esa búsqueda.',
    byesSectionTitle: 'Descansos asignados (+1 pt)',
    optionalPrintHint:
      'La impresión es opcional: puedes llevar todo el campeonato directamente desde aquí sin papel.',
    turnBadge: (n: number) => `Turno ${n}`,
    closeAssignments: 'Cerrar',
    rulesFrozenBadge: 'Reglamento oficial congelado',
    tabs: {
      tables: 'Mesas y resultados',
      standings: 'Clasificación',
      bracket: 'Llave',
      participants: 'Participantes',
      fixedPairsTab: 'Parejas fijas',
      rulesAudit: 'Reglamento y auditoría'
    },
    fixedPairsHelp:
      'En torneos por parejas fijas, ambos compañeros permanecen juntos durante todo el todos contra todos sin cambios de pareja.',
    fixedPairsHelpSwiss:
      'En Sistema suizo por parejas, los compañeros permanecen fijos y cada nueva jornada empareja por puntuación sin repetir rivales.',
    previousTurnsToggle: (count: number) =>
      `Corregir turnos anteriores de esta jornada (${count})`,
    swissEarlyTitle: 'Imposibilidad matemática demostrada',
    swissEarlyBody:
      'No existe ningún cruce válido sin repetir rivales. Como recurso excepcional, puedes cerrar el torneo con los resultados actuales.',
    individualSwissEarlyBody:
      'No existe ningún cruce válido sin repetir compañeros. Como recurso excepcional, puedes cerrar el torneo con los resultados actuales.',
    swissEarlyAction: 'Finalizar torneo con resultados actuales',
    swissEarlyConfirmTitle: '¿Confirmar cierre anticipado del torneo?',
    swissEarlyConfirmAction: 'Confirmar cierre anticipado',
    swissEarlyCancel: 'Volver',
    pairLabel: (num: number) => `Pareja #${num}`,
    restingPairTitle: (stage: string) => `Pareja que descansa en ${stage}`,
    allMatchesDone: (stage: string) => `Todas las mesas de ${stage} tienen resultado confirmado.`,
    pendingMatches: (count: number) =>
      `Faltan ${count} ${count === 1 ? 'mesa' : 'mesas'} por registrar resultado.`,
    simulateButton: 'Simular resultados (Prueba)',
    finalizeTournament: 'Finalizar torneo',
    closeAndAdvance: 'Siguiente ronda',
    tableLabel: (n: number) => `Mesa ${n}`,
    drawScore: (a: number, b: number) => `Empate (${a} - ${b})`,
    pendingBadge: 'Pendiente',
    pairA: 'Pareja A',
    pairB: 'Pareja B',
    winnerTag: '· Ganadora',
    correctResult: 'Corregir resultado',
    recordResult: 'Anotar puntos',
    r1ByesQualifying: 'Pase libre al azar en Clasificatoria 1 (avanzan a Ronda 2)',
    byesRegular: (stage: string) => `Descansan en ${stage}`,
    standingsTitle: 'Tabla de clasificación en vivo',
    standingsHint: 'Recalculada desde actas confirmadas',
    participantsHelp:
      'Si un participante debe ausentarse, puedes asignar un sustituto para mantener las mesas exactas sin descansos, o registrar su retiro administrativo para las rondas futuras sin alterar resultados ya completados.',
    statusActive: 'Activo',
    statusEliminated: (r: number) => `Eliminado tras R${r}`,
    statusWithdrawn: (r: number) => `Retirado tras R${r}`,
    substitutedFor: (name: string) => `Sustituyó a ${name}`,
    substituteBtn: 'Sustituir',
    withdrawBtn: 'Retirar',
    subNameLabel: (name: string) => `Nombre del sustituto para ${name}`,
    subPlaceholder: 'Ej. Carlos (Sustituto)',
    cancel: 'Cancelar',
    confirmSub: 'Confirmar sustituto',
    withdrawConfirmPrefix: '¿Confirmas el retiro administrativo de',
    withdrawConfirmSuffix: 'Solo se recalcularán rondas futuras.',
    confirmWithdraw: 'Confirmar retiro',
    frozenRulesTitle: 'Reglamento oficial congelado',
    downloadRulesPdf: 'Descargar reglamento PDF',
    auditTitle: 'Historial de resultados y correcciones',
    noAuditLogs: 'Todavía no se han registrado resultados en este torneo.',
    auditCorrectionLabel: (r: number, t: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Mesa ${t} — Corrección administrativa`
        : `Ronda ${r} · Mesa ${t} — Corrección administrativa`,
    auditRecordLabel: (r: number, t: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Mesa ${t} — Registro`
        : `Ronda ${r} · Mesa ${t} — Registro`,
    auditPrevDetail: (pa: number, pb: number, reason: string) =>
      `Marcador anterior: ${pa} - ${pb}. Motivo: ${reason}`
  },
  completed: {
    backHome: 'Volver al inicio',
    moreOptions: 'Más opciones',
    downloadReportPdf: 'Descargar reporte PDF',
    downloadRulesPdf: 'Descargar reglamento PDF',
    print: 'Imprimir',
    saveBackupCopy: 'Guardar copia de respaldo',
    backupSaved: (n: number) =>
      `¡Copia de respaldo guardada (${n} ${n === 1 ? 'torneo' : 'torneos'})!`,
    shareCardPng: 'Tarjeta WhatsApp (PNG)',
    shareCardReady: '¡Tarjeta PNG descargada lista para WhatsApp!',
    shareCardShared: '¡Tarjeta PNG compartida!',
    shareCardError: 'No se pudo generar la imagen en este navegador.',
    finishedBanner: (name: string) => `Torneo finalizado · ${name}`,
    championPairHeading: '🏆 Pareja campeona',
    coChampionPairsHeading: '🏆 Empate en 1.º puesto',
    championPairRecord: (num: number, w: number, d: number, l: number, pts: number, diff: string) =>
      `Pareja #${num} · ${w}V - ${d}E - ${l}D · ${pts} pts · Dif ${diff} pts`,
    fixedPairsCountLabel: 'Parejas inscritas',
    fixedPairsRoundRobinSummary: (pairs: number, cycles: number) =>
      `${pairs} parejas · ${cycles} ${cycles === 1 ? 'jornada' : 'jornadas'}`,
    fixedPairsSwissSummary: (pairs: number, cycles: number) =>
      `${pairs} parejas · ${cycles} ${cycles === 1 ? 'jornada suiza' : 'jornadas suizas'}`,
    individualSwissSummary: (players: number, cycles: number) =>
      `${players} jugadores · ${cycles} ${cycles === 1 ? 'jornada suiza' : 'jornadas suizas'}`,
    earlyTerminationBanner: (completed: number, planned: number) =>
      `Finalización anticipada (${completed} de ${planned} jornadas previstas): cerrado por imposibilidad matemática demostrada.`,
    individualChampion: 'Campeón Individual',
    coChampionsIndividualHeading: '🏆 Empate en 1.º puesto',
    championRecord: (num: number, w: number, d: number, l: number, diff: string) =>
      `#${num} · ${w}V - ${d}E - ${l}D · Diferencia ${diff} pts`,
    winningPairTitle: (a: number, b: number) => `Pareja Ganadora de la Final (${a} - ${b})`,
    winningPairSubtitle: 'Gran Final disputada a 1 sola partida decisiva entre los 4 finalistas.',
    bracketSectionTitle: 'Llave del torneo (Ruta a la Final)',
    statsTitle: 'Estadísticas del torneo',
    matchesPlayed: 'Partidas jugadas',
    timeDrawsCount: (n: number) => `${n} ${n === 1 ? 'empate por tiempo' : 'empates por tiempo'}`,
    totalPoints: 'Puntos totales anotados',
    noRepeatPartners: '0 compañeros repetidos',
    repeatPartners: (n: number) => `${n} repeticiones de compañero`,
    highestScore: 'Mayor puntaje en mesa',
    highestScoreDetail: (score: number, r: number, t: number, loser: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Mesa ${t} (${score}-${loser})`
        : `R${r} Mesa ${t} (${score}-${loser})`,
    noData: 'N/D',
    largestMargin: 'Mayor margen de victoria',
    largestMarginDetail: (r: number, t: number, w: number, l: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Mesa ${t} (${w}-${l})`
        : `R${r} Mesa ${t} (${w}-${l})`,
    finalStandings: 'Clasificación definitiva',
    roundsSummary: 'Resumen de rondas y mesas',
    tableShort: (n: number) => `M${n}:`,
    correctionsTitle: 'Correcciones administrativas registradas',
    correctionItem: (
      r: number,
      t: number,
      pa: number,
      pb: number,
      na: number,
      nb: number,
      reason: string,
      stageLabel?: string
    ) =>
      stageLabel
        ? `${stageLabel} · Mesa ${t}: ${pa}-${pb} → ${na}-${nb} (${reason})`
        : `Ronda ${r}, Mesa ${t}: ${pa}-${pb} → ${na}-${nb} (${reason})`
  },
  modalities: {
    backHome: 'Volver al inicio',
    title: 'Modalidades y reglamentos',
    subtitle:
      'Guía clara de los formatos disponibles en esta versión y de las modalidades previstas para futuras versiones.',
    implementedHeading: 'Disponible ahora',
    availableBadge: 'Disponible',
    individualSwissTitle: 'Individual con parejas rotativas — Método suizo',
    individualSwissDesc:
      'Disponible para cualquier cantidad desde 4 jugadores (hasta 200+). Cada jugador conserva su historial individual, cambia de compañero en cada jornada sin repetir (mientras sea posible) y enfrenta a rivales de récord similar (pudiendo repetir rivales).',
    roundsTitle: 'Individual con parejas rotativas — Por rondas',
    roundsDesc:
      'Ideal cuando la cantidad de jugadores es múltiplo de 4 (8, 12, 16, 20, 24...). Todos disputan exactamente las mismas rondas con 0 descansos y sin eliminaciones, rotando de compañero en cada ronda.',
    elimTitle: 'Individual con parejas rotativas — Clasificatoria + Eliminaciones',
    elimDesc:
      'Disponible para cualquier cantidad desde 4 jugadores. Inicia con 2 rondas clasificatorias (si no es múltiplo de 4, quienes descansan al azar en R1 tienen pase libre y juegan R2), corta a múltiplo exacto de 4 (16 → 8 → 4) con 0 descansos y cierra con una Gran Final de 1 sola partida.',
    fixedPairsTitle: 'Por parejas fijas — Todos contra todos',
    fixedPairsDesc:
      'Parejas permanentes formadas manualmente o mediante sorteo aleatorio reproducible por semilla. Cada pareja enfrenta exactamente una vez a las demás (N × (N − 1) / 2 partidos) con tabla por pareja y Pareja Campeona.',
    fixedPairsSwissTitle: 'Por parejas fijas — Sistema suizo',
    fixedPairsSwissDesc:
      'Jornadas progresivas desde 4 parejas fijas emparejando por puntuación sin repetir rivales, con descansos rotativos (+1 pt) y desempate por fuerza de rivales (Buchholz ajustado).',
    plannedHeading: 'Próximamente',
    plannedBadge: 'Prevista',
    plannedItems: [
      {
        title: 'Parejas fijas — Eliminación directa',
        desc: 'Cuadro de llaves directas entre parejas permanentes.'
      },
      {
        title: 'Ligas y ranking histórico',
        desc: 'Acumulado de varias jornadas con estadísticas históricas por club.'
      }
    ],
    coreRulesTitle: 'Reglas generales de puntuación, tiempo y contingencias',
    coreRulesItems: [
      'Meta de 100 puntos sin recorte: si una pareja termina con 133 puntos contra 84, se registran exactamente 133 y 84 para el diferencial individual.',
      'Cierre por tiempo (25 min): al sonar la alarma se termina solo la mano en curso y se anotan los puntos exactos. Si hay igualdad de puntos, queda registrada como empate (0.5 puntos de partida, sin muerte súbita).',
      'Si alguien debe retirarse a mitad del torneo: el organizador puede asignar un sustituto (conservando mesas exactas sin descansos) o registrar retiro administrativo recalculando solo rondas futuras.'
    ]
  },
  bracket: {
    roadToFinal: 'Ruta a la Final',
    qualifyingTitle: 'Clasificatoria (R1–R2)',
    exactCutTo: (n: number) => `Corte exacto a ${n} jugadores`,
    cutDefined: 'Corte definido',
    inProgress: 'En juego',
    qualifiedTo: (stage: string, n: number) => `Clasificados a ${stage} (${n})`,
    cutZone: (n: number) => `Zona de clasificación (Top ${n})`,
    eliminatedAtCut: 'Eliminados en corte',
    belowCut: 'Por debajo del corte',
    playersTables: (p: number, t: number) => `${p} jugadores · ${t} ${t === 1 ? 'mesa' : 'mesas'}`,
    stageDefined: 'Definida',
    stageActive: 'En juego',
    stagePending: 'Pendiente',
    tableNumber: (n: number) => `Mesa ${n}`,
    toBePlayed: 'Por jugar',
    championsTag: 'Campeones',
    advancesTag: 'Avanza',
    pairA: 'Pareja A',
    pairB: 'Pareja B',
    tableTbd: (n: number) => `Mesa ${n} · Por definir`,
    waitingPreviousStage: 'Esperando clasificados de la fase anterior.',
    championHeading: 'Campeón',
    individualChampion: 'Campeón Individual',
    winningFinalPair: 'Pareja Ganadora Final',
    tbdTitle: 'Por definir',
    tbdChampionDesc: 'Se proclama al cierre de la Gran Final.'
  },
  projection: {
    tablesAndClock: 'Mesas y reloj',
    liveBracket: 'Llave en vivo',
    exitProjection: 'Salir de proyección',
    expiredStatus: 'Tiempo agotado — Terminar únicamente la mano en curso',
    warningStatus: 'Últimos minutos de la ronda',
    runningStatus: 'Ronda en juego',
    pausedStatus: 'Cronómetro pausado / listo para iniciar',
    tableBadge: (n: number) => `Mesa ${n}`,
    playingBadge: 'En juego',
    pairA: 'Pareja A',
    pairB: 'Pareja B',
    byesLabel: 'Descansan / Pase libre:'
  },
  timer: {
    statusLabels: {
      pending: 'Lista para iniciar',
      in_progress: 'En juego',
      paused: 'Pausada',
      time_expired: 'Tiempo agotado — Terminar mano en curso',
      recording_results: 'Registrando resultados',
      completed: 'Ronda completada'
    },
    clockAria: 'Tiempo restante de la ronda',
    durationLabel: (mins: number) => `Duración: ${mins} min`,
    resume: 'Reanudar',
    startRound: 'Iniciar reloj',
    pause: 'Pausar',
    optionsLabel: 'Opciones del reloj',
    endTime: 'Finalizar tiempo',
    enableSoundAria: 'Activar sonido',
    muteSoundAria: 'Silenciar alarma',
    mutedLabel: 'Silenciado',
    soundActiveLabel: 'Alarma activa',
    testSoundAria: 'Probar sonido',
    testSoundLabel: 'Probar',
    warningNotice: (mins: number) => `Aviso: quedan ${mins} minutos para finalizar la ronda.`,
    expiredNotice:
      '¡Tiempo agotado! Terminen únicamente la mano en curso y registren los puntos exactos.',
    clockBackwardsNotice:
      'Se detectó un ajuste en el reloj del sistema; el tiempo previo se conservó sin pérdida.',
    expiredBanner:
      'Tiempo agotado: culminen la mano en curso y anoten los puntos reales (si empatan, queda registrado empate).',
    warningBanner: 'Últimos minutos de la ronda en curso.'
  },
  standings: {
    pos: 'Pos',
    player: 'Jugador',
    pair: 'Pareja',
    gp: 'PJ',
    w: 'V',
    d: 'E',
    l: 'D',
    pts: 'Pts',
    opp: 'Rivales',
    winPct: '% Efect.',
    pf: 'PF',
    pa: 'PC',
    diff: 'Dif',
    byes: 'Desc.',
    eliminatedBadge: 'Eliminado',
    withdrawnBadge: 'Retirado',
    substituteBadge: 'Sustituto',
    mobileScrollHint: 'Desliza horizontalmente para ver más columnas →'
  },
  matchModal: {
    saveFailed: 'No se guardó el marcador. Reintenta sin cerrar este formulario. Si cambió esta mesa, vuelve a abrirla para revisar el resultado.',
    correctTitle: (t: number) => `Corregir resultado — Mesa ${t}`,
    recordTitle: (t: number) => `Registrar resultado — Mesa ${t}`,
    subtitle: (target: number) => `Meta: ${target} pts · Se registran puntos reales sin recorte`,
    closeAria: 'Cerrar ventana',
    pairA: 'Pareja A',
    pairB: 'Pareja B',
    scorePairA: 'Puntos Pareja A',
    scorePairB: 'Puntos Pareja B',
    endReasonLabel: 'Motivo de cierre',
    endReasonTarget: (pts: number) => `Alcanzó o superó la meta (${pts} pts)`,
    endReasonTime: 'Se agotó el tiempo (terminó mano en curso)',
    endReasonAdmin: 'Corrección administrativa',
    correctionReasonLabel: 'Motivo de corrección (queda en auditoría)',
    correctionReasonPlaceholder: 'Ej. Error al transcribir hoja de Mesa 1',
    missingNumbersError: 'Ingresa los puntajes numéricos de ambas parejas.',
    missingCorrectionReasonError: 'Debes escribir el motivo de la corrección administrativa.',
    validDrawFeedback: (a: number, b: number) =>
      `Resultado válido: Empate por tiempo (${a} - ${b}), sin ganador ni perdedor.`,
    validWinFeedback: (pair: string, a: number, b: number) =>
      `Gana Pareja ${pair} (${a} - ${b}).`,
    cancel: 'Cancelar',
    saveCorrection: 'Guardar corrección',
    confirmResult: 'Confirmar resultado'
  },
  leaveModal: {
    title: '¿Salir de la vista del torneo?',
    subtitlePrefix: 'Estás saliendo de',
    reassurance:
      'No te preocupes: tu torneo sigue guardado automáticamente en este equipo y puedes retomarlo desde el inicio con “Continuar torneo”.',
    timerRunningNote:
      'El cronómetro de la ronda actual seguirá contando el tiempo transcurrido aunque salgas al inicio.',
    stayButton: 'Seguir en el torneo',
    leaveButton: 'Sí, salir al inicio'
  },
  deleteModal: {
    title: '¿Eliminar torneo?',
    subtitlePrefix: 'Vas a eliminar',
    warnings: {
      draft: 'Se eliminará este borrador y la lista de participantes registrados.',
      ready: 'Se eliminará este torneo preparado y su lista de participantes.',
      in_progress:
        'Este torneo está EN CURSO. Si lo eliminas, se perderán permanentemente sus rondas, cronómetro y marcadores.',
      completed:
        'Este torneo ya está FINALIZADO. Si lo eliminas, se perderán su campeón, clasificación e historial.',
      cancelled: 'Se eliminará permanentemente este registro.'
    },
    irreversibleSuffix: 'Esta acción no se puede deshacer.',
    cancel: 'Cancelar',
    confirmDelete: 'Sí, eliminar'
  },
  backupModal: {
    title: 'Copia de respaldo y restauración',
    subtitle: 'Guarda una copia de tus torneos o restáurala en otro equipo.',
    closeAria: 'Cerrar',
    exportHeading: '1. Guardar copia',
    exportCount: (n: number) =>
      `Actualmente hay ${n} ${n === 1 ? 'torneo guardado' : 'torneos guardados'} en este equipo.`,
    exportButton: 'Descargar copia',
    exportedSuccess: (n: number) =>
      `Copia descargada (${n} ${n === 1 ? 'torneo' : 'torneos'}).`,
    importHeading: '2. Restaurar desde copia',
    selectFileLabel: 'Seleccionar archivo de respaldo',
    pasteJsonLabel: 'O pegar respaldo guardado',
    emptyJsonError: 'Selecciona un archivo de respaldo o pega el texto guardado.',
    restoreSuccess: (imported: number, updated: number, total: number) =>
      `Restauración completada: ${imported} importado(s), ${updated} actualizado(s). Total en equipo: ${total}.`,
    restoreFailed: 'No se pudo restaurar el respaldo.',
    restoreButton: 'Restaurar respaldo',
    closeButton: 'Cerrar'
  },
  proModal: {
    upgradeTitle: 'Domino Tournament Manager Pro',
    activeTitle: 'Licencia Pro y Marca del Club',
    subtitleFree:
      'Organiza torneos 100% justos gratis hasta 16 jugadores, o desbloquea herramientas para clubes de por vida por $10.',
    subtitlePro: 'Tu licencia Pro está verificada y activa en este equipo.',
    closeAria: 'Cerrar ventana Pro',
    cancel: 'Cancelar',
    close: 'Cerrar',
    gateReasons: {
      player_limit: (max: number) =>
        `Tu lista superaría el límite gratuito de ${max} jugadores. Activa Pro para organizar torneos de 17+ jugadores.`,
      branding: 'La personalización con nombre y logo de tu club en TV y PDFs es una función Pro.',
      share_card: 'La descarga de la tarjeta PNG del campeón para WhatsApp está incluida en Pro.'
    },
    freeHeading: 'Gratis para siempre',
    freeBadge: '$0',
    freeFeatures: [
      'Hasta 16 jugadores · Funciona sin internet',
      'Ambas modalidades justas (Por rondas y Eliminaciones)',
      'Cronómetro, llave visual y tabla en vivo',
      'Copia de respaldo y reglamento listo'
    ],
    proHeading: 'Pro de por vida',
    proBadge: '$10 pago único',
    proFeatures: [
      'Jugadores ilimitados (17+ hasta 40+ mesas)',
      'Nombre y logo de tu club/partida en TV y PDFs',
      'PDFs limpios sin pie de edición gratuita',
      'Tarjeta resumen PNG para compartir en WhatsApp'
    ],
    paymentMethodsLabel: 'Métodos de pago aceptados en lanzamiento:',
    requestKeyTitle: 'Cómo obtener tu clave de por vida ($10 lanzamiento)',
    requestKeyDesc:
      'Sin suscripciones ni cuentas. Envía tu nombre o el de tu grupo por correo o WhatsApp para recibir tu clave Pro (DTM-PRO-1...).',
    contactCta: 'Solicitar clave Pro por correo',
    activateSectionTitle: '¿Ya tienes una clave de licencia?',
    keyInputLabel: 'Pega tu clave Pro firmada',
    keyPlaceholder: 'DTM-PRO-1....',
    activateButton: 'Activar Pro',
    activatingButton: 'Verificando...',
    activationSuccess: (holder: string) => `¡Pro activado! Licencia a nombre de ${holder}.`,
    errors: {
      empty: 'Pega primero tu clave de licencia Pro.',
      malformed: 'Formato inválido. La clave debe comenzar con DTM-PRO-1.',
      unsupported_version: 'Esta versión de licencia no es compatible con esta compilación.',
      invalid_signature: 'Firma de licencia inválida. Verifica que copiaste la clave completa.',
      crypto_unavailable: 'La verificación Ed25519 no está disponible en este navegador.'
    },
    activeBannerTitle: 'Licencia Pro Activa',
    licensedTo: 'A nombre de:',
    licenseIdLabel: 'ID de licencia:',
    issuedAtLabel: 'Emitida:',
    deactivateButton: 'Quitar licencia',
    brandingSectionTitle: 'Marca del Club / Evento (TV y PDFs)',
    brandingDesc:
      'Se guarda solo localmente en este equipo. Aparece en Modo Proyección, PDFs limpios y tarjeta de WhatsApp.',
    clubNameLabel: 'Nombre',
    clubNamePlaceholder: 'Ej. Club Dominó El Cafetal',
    logoLabel: 'Logo del club (PNG, JPEG, WebP, SVG · máx 250 KB)',
    chooseLogoButton: 'Subir logo',
    removeLogoButton: 'Quitar logo',
    saveBrandingButton: 'Guardar marca',
    brandingSavedMessage: 'Marca del club guardada en este equipo.'
  }
};
