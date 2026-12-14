export const en = {
  app: {
    title: 'Domino Tournament Manager',
    subtitle: 'Domino tournaments in minutes',
    homeNav: 'Home',
    modalitiesNav: 'Formats & Rules',
    modalitiesShortNav: 'Rules',
    closeAlert: 'Dismiss notice',
    unexpectedError: 'An unexpected error occurred.',
    installApp: 'Install app',
    getPro: 'Get Pro ($10)',
    proActive: 'Pro',
    switchToLight: 'Switch to light mode',
    switchToDark: 'Switch to dark mode',
    footerAbout: 'About',
    footerGuide: 'Tournament Guide',
    footerLicense: 'All rights reserved'
  },
  home: {
    heroTitle: 'Run your domino tournament in minutes',
    heroDescription:
      'Build balanced tables, run the clock, and track rounds effortlessly.',
    tournamentNameLabel: 'Tournament name',
    tournamentNamePlaceholder: 'e.g. Saturday Club Cup',
    modalityLabel: 'Tournament modality',
    modalityIndividual: 'Individual',
    modalityFixedPairs: 'Pairs',
    pairFormationLabel: 'Pair formation',
    pairFormationManual: 'Pre-formed pairs',
    pairFormationRandom: 'Random draw at start',
    modalityBadgeFixedPairs: 'Fixed Pairs',
    modalityBadgeIndividual: 'Individual',
    pairsCount: (n: number) => `${n} ${n === 1 ? 'pair' : 'pairs'}`,
    formatFixedPairsRoundRobin: 'Round Robin',
    formatFixedPairsSwiss: 'Swiss System',
    completedMetaFixedPairs: (pairs: number, turns: number) =>
      `${pairs} pairs · ${turns} ${turns === 1 ? 'round' : 'rounds'}`,
    championPairInline: (name: string) => `Champion pair: ${name}`,
    duplicateActiveNameError:
      'An active or draft tournament with this name already exists. Please choose a different name.',
    createButton: 'Create tournament',
    activeSectionTitle: 'Active & draft tournaments',
    recordSingular: 'record',
    recordPlural: 'records',
    emptyTitle: 'No tournaments created yet',
    emptyDescription:
      'Enter a name above and click “Create tournament” to register players.',
    participantsCount: (n: number) => `${n} participants`,
    formatIndividualSwiss: 'Swiss System',
    formatRounds: 'Fixed Rounds',
    formatElimination: 'Qualifying + Knockouts',
    deleteAria: (name: string) => `Delete ${name}`,
    deleteButton: 'Delete',
    continueTournament: 'Continue tournament',
    openDraft: 'Open',
    completedSectionTitle: 'Completed history',
    completedMeta: (players: number, rounds: number) => `${players} players · ${rounds} rounds`,
    viewSummary: 'View summary',
    sidebarModalitiesTitle: 'Formats & Rules',
    sidebarModalitiesDesc:
      'Learn how Fixed Rounds (multiples of 4, zero byes) and Qualifying + Knockouts work, including timing and tie-breaker rules.',
    viewModalitiesButton: 'View formats & rules',
    sidebarBackupTitle: 'Backup & transfer',
    sidebarBackupDesc:
      'Save a backup copy of your tournaments or move them to another phone or computer.',
    backupButton: 'Backup copy',
    sidebarTimeRuleTitle: 'Time expiration rule',
    sidebarTimeRuleDesc:
      'When the 25-minute clock expires, tables finish only the hand in progress and record exact points. Tied scores count as a draw (no sudden death).',
    sidebarProTitle: 'Pro Edition — $10 lifetime',
    sidebarProDesc:
      'Host 17+ players, brand the TV screen & PDFs with your club logo/name, and export WhatsApp champion cards.',
    sidebarProButton: 'Get Pro ($10) / Activate key',
    sidebarBrandingTitle: 'Club Branding & Pro License',
    sidebarBrandingDesc:
      'Your Pro license is active on this device. Customize your club name and logo for TV & PDFs.',
    sidebarBrandingButton: 'Manage Pro & Club Branding',
    status: {
      draft: 'Draft',
      ready: 'Ready',
      in_progress: 'In progress',
      completed: 'Completed',
      cancelled: 'Cancelled'
    }
  },
  registration: {
    backHome: 'Back to home',
    title: 'Players',
    tournamentLabel: 'Tournament:',
    generateButton: 'Continue',
    registeredSingular: 'player',
    registeredPlural: 'players',
    tablesCount: (n: number) => `${n} ${n === 1 ? 'table' : 'tables'}`,
    needMorePlayers: (missing: number) =>
      `Need ${missing} more ${missing === 1 ? 'player' : 'players'} (min 4).`,
    multipleOf4Banner: 'Ready: full tables with zero byes.',
    singleNameLabel: 'Player name',
    singleNamePlaceholder: 'e.g. Alex Rivera',
    addPlayerButton: 'Add',
    bulkToggleLabel: 'Paste list',
    bulkLabel: 'Paste player list',
    bulkHint: '1 name per line',
    bulkPlaceholder: 'Carlos\nMaria\nJose\nAna',
    addListButton: 'Add list',
    sampleToggleLabel: 'Sample players',
    quickSampleTitle: 'Sample players',
    quickSamplePlayers: (n: number) => `${n} players`,
    rosterTitle: (n: number) => `Registered roster (${n})`,
    rosterSearchPlaceholder: 'Search by name or #number...',
    rosterSearchAria: 'Search roster',
    rosterSearchNoMatches: 'No matches for this search.',
    autoNumbering: 'Auto-numbered',
    emptyRoster: 'No players registered in this tournament yet.',
    saveNameAria: 'Save name',
    editPlayerAria: (name: string) => `Edit ${name}`,
    removePlayerAria: (name: string) => `Remove ${name}`,
    freeLimitHint: (count: number, max: number) => `Free tier: ${count} / ${max} players`,
    freeLimitReached: (max: number) =>
      `Free limit of ${max} players reached. Unlock Pro for 17+ players.`,
    upgradeProShort: 'Get Pro ($10)',
    proTag: 'Pro',
    fixedPairs: {
      title: 'Pairs',
      modalityLockedBadge: 'Pairs',
      formationLabel: 'Pair setup',
      formationManual: 'Pre-formed pairs',
      formationRandom: 'Random draw',
      needMorePairs: (missing: number) =>
        `Add ${missing} more ${missing === 1 ? 'pair' : 'pairs'} (minimum 2).`,
      readyBannerTitle: (pairs: number, matches: number, tables: number) =>
        `${pairs} pairs · ${matches} matches · ${tables} ${tables === 1 ? 'table' : 'tables'}`,
      readyBannerHintOdd: 'Odd count: 1 pair rests per round.',
      readyBannerHintEven: 'Every pair plays with zero byes.',
      player1Label: 'Player 1',
      player1Placeholder: 'e.g. Jose',
      player2Label: 'Player 2',
      player2Placeholder: 'e.g. Pedro',
      addPairButton: 'Add pair',
      bulkToggleLabel: 'Paste pairs list',
      bulkLabel: 'Paste pairs list',
      bulkHint: 'Format: Player 1 / Player 2',
      bulkPlaceholder: 'Jose / Pedro\nLuis / Carlos\nMiguel / Ramon',
      addBulkPairsButton: 'Add pairs list',
      sampleToggleLabel: 'Sample pairs',
      quickSampleTitle: 'Sample pairs',
      quickSamplePairs: (n: number) => `${n} pairs`,
      pairsRosterTitle: (n: number) => `Pairs (${n})`,
      emptyPairsRoster: 'No fixed pairs registered yet.',
      editPairAria: (name: string) => `Edit pair ${name}`,
      removePairAria: (name: string) => `Remove pair ${name}`,
      randomNeedEvenHint: (count: number) =>
        count < 4
          ? `Need ${4 - count} more players (min 4, even count).`
          : count % 2 !== 0
            ? `${count} players (odd): add 1 more player.`
            : `${count} players ready for ${count / 2} drawn pairs.`,
      drawPairsButton: 'Draw pairs',
      redrawPairsButton: 'Reshuffle pairs',
      drawSeedHint: (seed: string) => `Draw #${seed}`,
      drawnPairsPreviewTitle: (n: number) => `Drawn pairs (${n})`,
      drawnPairsPendingHint: 'Click “Draw pairs” or click “Continue”.'
    }
  },
  preview: {
    editParticipants: 'Edit players',
    editPairs: 'Edit pairs',
    title: 'Initial tables',
    subtitlePrefix: 'Tournament:',
    regenerateSeed: 'Reshuffle tables',
    confirmAndStart: 'Start tournament',
    settingsToggleLabel: 'Tournament settings',
    calendarToggleLabel: 'Full schedule',
    rulesToggleLabel: 'Official rules',
    formatSectionTitle: 'Format',
    selectedBadge: 'Selected',
    recommendedBadge: 'Recommended',
    min4PairsBadge: 'Min. 4 pairs',
    comingSoonBadge: 'Coming soon',
    requiresMultipleOf4: 'Requires multiple of 4',
    tablesCardLabel: 'Tables',
    initialTables: 'Initial tables',
    tablesPerTurnLabel: 'Tables per turn',
    activeAndByes: (active: number, byes: number) =>
      `${active} active · ${byes} ${byes === 1 ? 'bye' : 'byes'}`,
    fixedPairsActiveAndByes: (activePairs: number, byePairs: number) =>
      `${activePairs} playing pairs · ${byePairs} resting`,
    totalRounds: 'Total rounds',
    totalMatchdaysAndMatches: (matches: number) => `${matches} total matches`,
    swissSummaryDetail: (turns: number, matches: number) => `${turns} turns · ${matches} matches`,
    swissRoundsCountLabel: 'Number of rounds',
    swissRoundsOption: (r: number, recommended: boolean) =>
      `${r} rounds${recommended ? ' (Recommended)' : ''}`,
    turnsSummaryValue: (turns: number) => `${turns}`,
    turnsDetailHint: (cycles: number, matches: number) =>
      `${cycles} ${cycles === 1 ? 'matchday' : 'matchdays'} · ${matches} ${matches === 1 ? 'match' : 'matches'}`,
    roundsAllPlayHint: 'Equal games for all (0 byes)',
    roundsElimHint: 'Single-match Grand Final',
    estimatedDuration: 'Estimated duration',
    minutesPerRound: (mins: number, warnMins?: number) =>
      warnMins ? `${mins} min per round · ${warnMins}-min alert` : `${mins} min per round`,
    matchTarget: 'Match target',
    pointsUnit: (pts: number) => `${pts} pts`,
    uncappedPointsHint: 'Full uncapped scores',
    quickSettings: 'Quick settings',
    targetScoreLabel: 'Target score',
    pointsOption: (pts: number) => `${pts} points`,
    roundDurationLabel: 'Round duration',
    minutesOption: (mins: number) => `${mins} minutes`,
    maxTablesLabel: 'Available physical tables',
    maxTablesUnlimited: 'Unlimited (all simultaneously)',
    maxTablesCustomOption: 'Custom limit',
    maxTablesCountLabel: 'Number of physical tables',
    maxTablesTurnsHint: (tables: number, turns: number) =>
      `${tables} ${tables === 1 ? 'table' : 'tables'} · ${turns} ${turns === 1 ? 'turn' : 'turns'} per round`,
    maxTablesOption: (n: number) => `${n} ${n === 1 ? 'table' : 'tables'}`,
    finalTieBreakerLabel: '1st place exact tie policy',
    tieBreakerSharedTitle: 'Declare shared 1st place (co-champions)',
    tieBreakerPlayoff: 'Require extra playoff match / co-champions',
    confirmedPairsTitle: (n: number) => `Confirmed fixed pairs (${n})`,
    roundRobinCalendarTitle: (turns: number) => `Complete Round Robin schedule (${turns} turns)`,
    byePairPrefix: 'Resting:',
    roundsCountLabel: 'Number of rounds',
    roundsOption: (r: number, recommended: boolean) =>
      `${r} rounds${recommended ? ' (Recommended)' : ''}`,
    pairingModeLabel: 'Pairing generation',
    pairingHybrid: 'Competitive hybrid (Recommended)',
    pairingFixed: 'Pre-built fixed schedule',
    eliminationStagesTitle: 'Scheduled elimination stages',
    stageMeta: (p: number, t: number, b: number) =>
      `${p}p · ${t} ${t === 1 ? 'table' : 'tables'} · ${b > 0 ? `${b} free pass` : '0 byes'}`,
    round1PreviewTitle: (stageName: string) => stageName,
    seedLabel: (seed: string) => `Draw #${seed}`,
    tableLabel: (n: number) => `Table ${n}`,
    pairA: 'Pair A',
    pairB: 'Pair B',
    vs: 'VS',
    r1ByesQualifying: 'Random free pass in Qualifying 1 (advances to Round 2)',
    r1ByesRegular: 'Resting in Round 1',
    generatedRulesTitle: 'Generated official rules',
    downloadRulesPdf: 'Download Rules PDF'
  },
  active: {
    leaveHome: 'Exit to home',
    startedBadge: 'Tournament started',
    autoSaveBadge: 'Auto-saved',
    roundProgress: (stage: string, cur: number, total: number, target: number) =>
      stage.trim().toLowerCase() === `round ${cur}`
        ? `Round ${cur} of ${total} · Target ${target} pts`
        : `${stage} · Round ${cur} of ${total} · Target ${target} pts`,
    projectionButton: 'Projection mode',
    viewAssignmentsButton: 'View assignments',
    downloadTableSheetsPdf: 'Download Table Sheets PDF',
    downloadTableSheetsWithCount: (n: number) =>
      `Download Table Sheets PDF (${n} ${n === 1 ? 'sheet' : 'sheets'})`,
    downloadAssignmentsListPdf: 'Master List PDF',
    assignmentsModalTitle: 'Table assignments',
    scopeCurrentTurn: (turn: number, total: number) => `Current turn (${turn} of ${total})`,
    scopeFullJornada: (cycle: number, totalTables: number) =>
      `Full round (${cycle} · ${totalTables} ${totalTables === 1 ? 'table' : 'tables'})`,
    searchAssignmentsPlaceholder: 'Search by name, #number, code (12A) or table...',
    quickTableFilterPlaceholder: 'Filter player, code (12A) or table...',
    noMatchingAssignments: 'No tables match that search.',
    byesSectionTitle: 'Assigned byes (+1 pt)',
    optionalPrintHint:
      'Printing is optional: you can run the entire tournament digitally without paper.',
    turnBadge: (n: number) => `Turn ${n}`,
    closeAssignments: 'Close',
    rulesFrozenBadge: 'Official rules locked',
    tabs: {
      tables: 'Tables & results',
      standings: 'Standings',
      bracket: 'Bracket',
      participants: 'Players',
      fixedPairsTab: 'Fixed pairs',
      rulesAudit: 'Rules & audit'
    },
    fixedPairsHelp:
      'In Fixed Pairs tournaments, teammates stay paired permanently until the end of the Round Robin schedule.',
    fixedPairsHelpSwiss:
      'In Fixed Pairs Swiss tournaments, partners stay fixed and each new round scores-pairs teams without repeating opponents.',
    previousTurnsToggle: (count: number) => `Edit earlier turns in this round (${count})`,
    swissEarlyTitle: 'Proven mathematical pairing block',
    swissEarlyBody:
      'No valid pairing exists without repeating opponents. As an exceptional measure, you may finish the tournament with current results.',
    individualSwissEarlyBody:
      'No valid pairing exists without repeating partners. As an exceptional measure, you may finish the tournament with current results.',
    swissEarlyAction: 'Finish tournament with current results',
    swissEarlyConfirmTitle: 'Confirm early tournament finish?',
    swissEarlyConfirmAction: 'Confirm early finish',
    swissEarlyCancel: 'Go back',
    pairLabel: (num: number) => `Pair #${num}`,
    restingPairTitle: (stage: string) => `Resting pair in ${stage}`,
    allMatchesDone: (stage: string) => `All tables in ${stage} have confirmed results.`,
    pendingMatches: (count: number) =>
      `${count} ${count === 1 ? 'table' : 'tables'} remaining to record results.`,
    simulateButton: 'Simulate results (Test)',
    finalizeTournament: 'Finish tournament',
    closeAndAdvance: 'Next round',
    tableLabel: (n: number) => `Table ${n}`,
    drawScore: (a: number, b: number) => `Draw (${a} - ${b})`,
    pendingBadge: 'Pending',
    pairA: 'Pair A',
    pairB: 'Pair B',
    winnerTag: '· Winners',
    correctResult: 'Edit result',
    recordResult: 'Enter score',
    r1ByesQualifying: 'Random free pass in Qualifying 1 (advances to Round 2)',
    byesRegular: (stage: string) => `Byes in ${stage}`,
    standingsTitle: 'Live standings',
    standingsHint: 'Recomputed from confirmed match records',
    participantsHelp:
      'If a player cannot continue, you can assign a substitute to keep exact tables with zero byes, or record an administrative withdrawal for future rounds only without altering completed rounds.',
    statusActive: 'Active',
    statusEliminated: (r: number) => `Eliminated after R${r}`,
    statusWithdrawn: (r: number) => `Withdrawn after R${r}`,
    substitutedFor: (name: string) => `Replaced ${name}`,
    substituteBtn: 'Substitute',
    withdrawBtn: 'Withdraw',
    subNameLabel: (name: string) => `Substitute name for ${name}`,
    subPlaceholder: 'e.g. Carlos (Substitute)',
    cancel: 'Cancel',
    confirmSub: 'Confirm substitute',
    withdrawConfirmPrefix: 'Confirm administrative withdrawal for',
    withdrawConfirmSuffix: 'Only future rounds will be recalculated.',
    confirmWithdraw: 'Confirm withdrawal',
    frozenRulesTitle: 'Locked official rules',
    downloadRulesPdf: 'Download Rules PDF',
    auditTitle: 'Results & correction log',
    noAuditLogs: 'No match results recorded in this tournament yet.',
    auditCorrectionLabel: (r: number, t: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Table ${t} — Admin correction`
        : `Round ${r} · Table ${t} — Admin correction`,
    auditRecordLabel: (r: number, t: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Table ${t} — Recorded`
        : `Round ${r} · Table ${t} — Recorded`,
    auditPrevDetail: (pa: number, pb: number, reason: string) =>
      `Previous score: ${pa} - ${pb}. Reason: ${reason}`
  },
  completed: {
    backHome: 'Back to home',
    moreOptions: 'More options',
    downloadReportPdf: 'Download Report PDF',
    downloadRulesPdf: 'Download Rules PDF',
    print: 'Print',
    saveBackupCopy: 'Save backup copy',
    backupSaved: (n: number) =>
      `Backup copy saved (${n} ${n === 1 ? 'tournament' : 'tournaments'})!`,
    shareCardPng: 'Share WhatsApp Card (PNG)',
    shareCardReady: 'Summary card PNG downloaded!',
    shareCardShared: 'Summary card shared!',
    shareCardError: 'Could not generate the summary image on this browser.',
    finishedBanner: (name: string) => `Tournament completed · ${name}`,
    championPairHeading: '🏆 Champion Pair',
    coChampionPairsHeading: '🏆 1st Place Tie · Co-Champions',
    championPairRecord: (num: number, w: number, d: number, l: number, pts: number, diff: string) =>
      `Pair #${num} · ${w}W - ${d}D - ${l}L · ${pts} pts · Diff ${diff} pts`,
    fixedPairsCountLabel: 'Participating pairs',
    fixedPairsRoundRobinSummary: (pairs: number, cycles: number) =>
      `${pairs} pairs · ${cycles} ${cycles === 1 ? 'round' : 'rounds'}`,
    fixedPairsSwissSummary: (pairs: number, cycles: number) =>
      `${pairs} pairs · ${cycles} Swiss ${cycles === 1 ? 'round' : 'rounds'}`,
    individualSwissSummary: (players: number, cycles: number) =>
      `${players} players · ${cycles} Swiss ${cycles === 1 ? 'round' : 'rounds'}`,
    earlyTerminationBanner: (completed: number, planned: number) =>
      `Early termination (${completed} of ${planned} planned rounds): closed after proven mathematical impossibility.`,
    individualChampion: 'Individual Champion',
    coChampionsIndividualHeading: '🏆 1st Place Tie · Co-Champions',
    championRecord: (num: number, w: number, d: number, l: number, diff: string) =>
      `#${num} · ${w}W - ${d}D - ${l}L · Diff ${diff} pts`,
    winningPairTitle: (a: number, b: number) => `Grand Final Winning Pair (${a} - ${b})`,
    winningPairSubtitle: 'Single decisive Grand Final match among the top 4 finalists.',
    bracketSectionTitle: 'Tournament Bracket (Road to the Final)',
    statsTitle: 'Tournament statistics',
    matchesPlayed: 'Matches played',
    timeDrawsCount: (n: number) => `${n} ${n === 1 ? 'time draw' : 'time draws'}`,
    totalPoints: 'Total points scored',
    noRepeatPartners: '0 repeat partners',
    repeatPartners: (n: number) => `${n} partner repeats`,
    highestScore: 'Highest table score',
    highestScoreDetail: (score: number, r: number, t: number, loser: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Table ${t} (${score}-${loser})`
        : `R${r} Table ${t} (${score}-${loser})`,
    noData: 'N/A',
    largestMargin: 'Largest victory margin',
    largestMarginDetail: (r: number, t: number, w: number, l: number, stageLabel?: string) =>
      stageLabel
        ? `${stageLabel} · Table ${t} (${w}-${l})`
        : `R${r} Table ${t} (${w}-${l})`,
    finalStandings: 'Final standings',
    roundsSummary: 'Rounds & tables summary',
    tableShort: (n: number) => `T${n}:`,
    correctionsTitle: 'Recorded admin corrections',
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
        ? `${stageLabel} · Table ${t}: ${pa}-${pb} -> ${na}-${nb} (${reason})`
        : `Round ${r}, Table ${t}: ${pa}-${pb} -> ${na}-${nb} (${reason})`
  },
  modalities: {
    backHome: 'Back to home',
    title: 'Formats & Rules',
    subtitle: 'Clear guide to currently available tournament formats and planned club expansions.',
    implementedHeading: 'Available now',
    availableBadge: 'Available',
    individualSwissTitle: 'Individual Rotating Pairs — Swiss System',
    individualSwissDesc:
      'Available for any player count from 4 upward (tested up to 200+). Each player keeps an individual record, rotates partners every round without repeating while mathematically possible, and faces similar standings (repeat opponents allowed).',
    roundsTitle: 'Individual Rotating Pairs — Fixed Rounds',
    roundsDesc:
      'Best when player count is a multiple of 4 (8, 12, 16, 20, 24...). Every player plays the exact same number of rounds with 0 byes and no eliminations, rotating partners each round.',
    elimTitle: 'Individual Rotating Pairs — Qualifying + Knockouts',
    elimDesc:
      'Available for any player count from 4 upward. Starts with 2 qualifying rounds (if not a multiple of 4, random R1 resting players get a free pass and play R2), cuts to an exact multiple of 4 (16 -> 8 -> 4) with 0 byes, and ends in a single-match Grand Final.',
    fixedPairsTitle: 'Fixed Pairs — Round Robin (All vs All)',
    fixedPairsDesc:
      'Two-player teams stay together for the entire tournament, formed manually or via reproducible random draw. Every pair faces every other pair exactly once (N x (N - 1) / 2 matches) with team standings and a Champion Pair.',
    fixedPairsSwissTitle: 'Fixed Pairs — Swiss System',
    fixedPairsSwissDesc:
      'Progressive score-paired rounds from 4+ fixed pairs without repeating opponents, rotating byes (+1 pt), and Adjusted Buchholz opponent-strength tie-breaks.',
    plannedHeading: 'Coming soon',
    plannedBadge: 'Planned',
    plannedItems: [
      {
        title: 'Fixed Pairs — Single Elimination',
        desc: 'Direct knockout brackets for permanent pairs.'
      },
      {
        title: 'Club Leagues & Seasons',
        desc: 'Multi-session cumulative standings and club season stats.'
      }
    ],
    coreRulesTitle: 'General scoring, timing & contingency rules',
    coreRulesItems: [
      '100-point target without capping: if a pair finishes 133 to 84, exact points (133 and 84) count toward differential.',
      'Time expiration (25 min): when the alarm sounds, finish only the current hand and record exact scores. Equal scores record a draw (0.5 match pts, no sudden death).',
      'Mid-tournament absences: the organizer can assign a substitute (keeping exact tables with 0 byes) or record a withdrawal recalculating future rounds only.'
    ]
  },
  bracket: {
    roadToFinal: 'Road to the Final',
    qualifyingTitle: 'Qualifying (R1–R2)',
    exactCutTo: (n: number) => `Exact cut to ${n} players`,
    cutDefined: 'Cut set',
    inProgress: 'In progress',
    qualifiedTo: (stage: string, n: number) => `Qualified for ${stage} (${n})`,
    cutZone: (n: number) => `Qualification zone (Top ${n})`,
    eliminatedAtCut: 'Eliminated at cut',
    belowCut: 'Below the cut',
    playersTables: (p: number, t: number) => `${p} players · ${t} ${t === 1 ? 'table' : 'tables'}`,
    stageDefined: 'Completed',
    stageActive: 'Playing',
    stagePending: 'Pending',
    tableNumber: (n: number) => `Table ${n}`,
    toBePlayed: 'To play',
    championsTag: 'Champions',
    advancesTag: 'Advances',
    pairA: 'Pair A',
    pairB: 'Pair B',
    tableTbd: (n: number) => `Table ${n} · TBD`,
    waitingPreviousStage: 'Waiting for qualifiers from previous stage.',
    championHeading: 'Champion',
    individualChampion: 'Individual Champion',
    winningFinalPair: 'Grand Final Winning Pair',
    tbdTitle: 'To be decided',
    tbdChampionDesc: 'Crowned at the end of the Grand Final.'
  },
  projection: {
    tablesAndClock: 'Tables & clock',
    liveBracket: 'Live bracket',
    exitProjection: 'Exit projection',
    expiredStatus: 'Time expired — Finish current hand only',
    warningStatus: 'Final minutes of the round',
    runningStatus: 'Round in progress',
    pausedStatus: 'Timer paused / ready to start',
    tableBadge: (n: number) => `Table ${n}`,
    playingBadge: 'Playing',
    pairA: 'Pair A',
    pairB: 'Pair B',
    byesLabel: 'Byes / Free pass:'
  },
  timer: {
    statusLabels: {
      pending: 'Ready to start',
      in_progress: 'In progress',
      paused: 'Paused',
      time_expired: 'Time expired — Finish current hand',
      recording_results: 'Recording results',
      completed: 'Round completed'
    },
    clockAria: 'Round time remaining',
    durationLabel: (mins: number) => `Duration: ${mins} min`,
    resume: 'Resume',
    startRound: 'Start clock',
    pause: 'Pause',
    optionsLabel: 'Clock options',
    endTime: 'End timer',
    enableSoundAria: 'Unmute alarm',
    muteSoundAria: 'Mute alarm',
    mutedLabel: 'Muted',
    soundActiveLabel: 'Alarm on',
    testSoundAria: 'Test alarm sound',
    testSoundLabel: 'Test',
    warningNotice: (mins: number) => `Warning: ${mins} minutes left in this round.`,
    expiredNotice: 'Time expired! Finish only the hand in progress and record exact scores.',
    clockBackwardsNotice: 'System clock adjustment detected; previous elapsed time was preserved safely.',
    expiredBanner: 'Time expired: finish the current hand and record exact scores (ties count as draws).',
    warningBanner: 'Final minutes of the current round.'
  },
  standings: {
    pos: 'Pos',
    player: 'Player',
    pair: 'Pair',
    gp: 'GP',
    w: 'W',
    d: 'D',
    l: 'L',
    pts: 'Pts',
    opp: 'Opp',
    winPct: 'Win %',
    pf: 'PF',
    pa: 'PA',
    diff: 'Diff',
    byes: 'Byes',
    eliminatedBadge: 'Eliminated',
    withdrawnBadge: 'Withdrawn',
    substituteBadge: 'Substitute',
    mobileScrollHint: 'Swipe horizontally for more columns →'
  },
  matchModal: {
    saveFailed: 'Score not saved. Retry without closing this form. If this table changed, reopen it to review the saved score.',
    correctTitle: (t: number) => `Edit result — Table ${t}`,
    recordTitle: (t: number) => `Record result — Table ${t}`,
    subtitle: (target: number) => `Target: ${target} pts · Full actual scores recorded`,
    closeAria: 'Close modal',
    pairA: 'Pair A',
    pairB: 'Pair B',
    scorePairA: 'Pair A Score',
    scorePairB: 'Pair B Score',
    endReasonLabel: 'How match ended',
    endReasonTarget: (pts: number) => `Reached or exceeded target (${pts} pts)`,
    endReasonTime: 'Time expired (finished hand in progress)',
    endReasonAdmin: 'Administrative correction',
    correctionReasonLabel: 'Correction reason (saved to audit log)',
    correctionReasonPlaceholder: 'e.g. Transcription fix from Table 1 sheet',
    missingNumbersError: 'Enter numeric scores for both pairs.',
    missingCorrectionReasonError: 'Please enter a reason for the administrative correction.',
    validDrawFeedback: (a: number, b: number) =>
      `Valid score: Time draw (${a} - ${b}), no winner or loser.`,
    validWinFeedback: (pair: string, a: number, b: number) =>
      `Pair ${pair} wins (${a} - ${b}).`,
    cancel: 'Cancel',
    saveCorrection: 'Save correction',
    confirmResult: 'Confirm result'
  },
  leaveModal: {
    title: 'Exit active tournament view?',
    subtitlePrefix: 'You are leaving',
    reassurance:
      'Don’t worry: your tournament is safely auto-saved on this device and you can resume anytime with “Continue tournament”.',
    timerRunningNote:
      'The current round timer will keep tracking elapsed time even while you visit the home screen.',
    stayButton: 'Stay in tournament',
    leaveButton: 'Yes, exit to home'
  },
  deleteModal: {
    title: 'Delete tournament?',
    subtitlePrefix: 'You are about to delete',
    warnings: {
      draft: 'This draft and its registered player list will be deleted.',
      ready: 'This prepared tournament and its player list will be deleted.',
      in_progress:
        'This tournament is IN PROGRESS. Deleting it permanently removes all rounds, timer state, and scores.',
      completed:
        'This tournament is COMPLETED. Deleting it permanently removes its champion, standings, and history.',
      cancelled: 'This record will be permanently deleted.'
    },
    irreversibleSuffix: 'This action cannot be undone.',
    cancel: 'Cancel',
    confirmDelete: 'Yes, delete'
  },
  backupModal: {
    title: 'Backup & restore',
    subtitle: 'Save a backup file of your tournaments or restore them on another device.',
    closeAria: 'Close',
    exportHeading: '1. Save backup',
    exportCount: (n: number) =>
      `There ${n === 1 ? 'is' : 'are'} currently ${n} saved ${n === 1 ? 'tournament' : 'tournaments'} on this device.`,
    exportButton: 'Download backup',
    exportedSuccess: (n: number) =>
      `Backup saved (${n} ${n === 1 ? 'tournament' : 'tournaments'}).`,
    importHeading: '2. Restore from backup',
    selectFileLabel: 'Choose backup file',
    pasteJsonLabel: 'Or paste backup text',
    emptyJsonError: 'Choose a backup file or paste the saved backup text.',
    restoreSuccess: (imported: number, updated: number, total: number) =>
      `Restore complete: ${imported} imported, ${updated} updated. Total on device: ${total}.`,
    restoreFailed: 'Could not restore backup.',
    restoreButton: 'Restore backup',
    closeButton: 'Close'
  },
  proModal: {
    upgradeTitle: 'Domino Tournament Manager Pro',
    activeTitle: 'Pro License & Club Branding',
    subtitleFree:
      'Keep tournaments 100% fair for free up to 16 players, or unlock club hosting tools forever with a one-time $10 key.',
    subtitlePro: 'Your Pro license is active on this device.',
    closeAria: 'Close Pro modal',
    cancel: 'Cancel',
    close: 'Close',
    gateReasons: {
      player_limit: (max: number) =>
        `Your roster would exceed the ${max}-player Free limit. Unlock Pro to host 17+ players in rotating pairs or elimination.`,
      branding: 'Club name & logo customization on TV projection and PDFs is a Pro feature.',
      share_card: 'One-click WhatsApp Champion Card PNG export is included in Pro.'
    },
    freeHeading: 'Free Forever',
    freeBadge: '$0',
    freeFeatures: [
      'Up to 16 players · Works without internet',
      'Both fair formats (Fixed Rounds & Knockouts)',
      'Round clock, visual bracket & live standings',
      'Backup copy & printable rules'
    ],
    proHeading: 'Pro Lifetime',
    proBadge: '$10 one-time',
    proFeatures: [
      'Unlimited players (17+ up to 40+ tables)',
      'Your Club / Event Name + Logo on TV & PDFs',
      'Clean PDFs with no Free Edition footer',
      'Shareable WhatsApp Champion Card (PNG)'
    ],
    paymentMethodsLabel: 'Accepted launch payment methods:',
    requestKeyTitle: 'How to get your lifetime key ($10 launch)',
    requestKeyDesc:
      'No subscriptions, no login. Send your Organizer / Group Name via email or WhatsApp to receive your Pro key (DTM-PRO-1...).',
    contactCta: 'Request Pro Key via Email',
    activateSectionTitle: 'Already have a license key?',
    keyInputLabel: 'Paste your signed Pro key',
    keyPlaceholder: 'DTM-PRO-1....',
    activateButton: 'Activate Pro',
    activatingButton: 'Verifying...',
    activationSuccess: (holder: string) => `Pro unlocked! Licensed to ${holder}.`,
    errors: {
      empty: 'Paste your Pro license key first.',
      malformed: 'Invalid key format. It should start with DTM-PRO-1.',
      unsupported_version: 'This license version is not supported by this app build.',
      invalid_signature: 'Invalid license signature. Check that the entire key was copied cleanly.',
      crypto_unavailable: 'Web Crypto Ed25519 verification is unavailable in this browser.'
    },
    activeBannerTitle: 'Pro License Active',
    licensedTo: 'Licensed to:',
    licenseIdLabel: 'License ID:',
    issuedAtLabel: 'Issued:',
    deactivateButton: 'Deactivate key',
    brandingSectionTitle: 'Club / Event Branding (TV & PDFs)',
    brandingDesc:
      'Stored locally on this device only. Appears in TV Projection Mode, clean PDFs, and WhatsApp cards.',
    clubNameLabel: 'Name',
    clubNamePlaceholder: 'e.g. Saturday Domino Club',
    logoLabel: 'Club logo (PNG, JPEG, WebP, SVG · max 250 KB)',
    chooseLogoButton: 'Upload logo image',
    removeLogoButton: 'Remove logo',
    saveBrandingButton: 'Save branding',
    brandingSavedMessage: 'Club branding saved on this device.'
  }
};

export type Translations = typeof en;
