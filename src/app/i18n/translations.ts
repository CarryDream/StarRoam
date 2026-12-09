import type {
  AchievementDefinition,
  AchievementId,
  CameraPresetId,
  ComboTier,
  FailReason,
  GuardrailSideMode,
  Locale,
  MusicThemeId,
  Phase,
  QualityPreset,
} from '@/game/contracts';

export interface LocalizedLevelCopy {
  readonly name: string;
  readonly subtitle: string;
}

export interface LocalizedSkinCopy {
  readonly label: string;
  readonly requirement: string;
}

export interface LocalizedAchievementCopy {
  readonly title: string;
  readonly description: string;
}

export interface UiTranslationDictionary {
  readonly common: {
    readonly back: string;
    readonly close: string;
    readonly cancel: string;
    readonly starroam: string;
  };
  readonly hud: {
    readonly defaultSubtitle: string;
    readonly phaseLabels: Record<Phase, string>;
    readonly qualityLabels: Record<QualityPreset, string>;
    readonly comboTierLabels: Record<ComboTier, string>;
    readonly levelSelectBtn: string;
    readonly levelSelectTitle: string;
    readonly growthBtn: string;
    readonly growthTitle: string;
    readonly metricsAria: string;
    readonly progressTitle: (pct: number) => string;
    readonly progressAria: (pct: number) => string;
    readonly scoreLabel: string;
    readonly scoreTitle: string;
    readonly timerTitle: string;
    readonly coinsTitle: string;
    readonly checkpointBadge: string;
    readonly checkpointTitle: string;
    readonly cycleSkinTitle: (skinLabel: string) => string;
    readonly cycleQualityTitle: string;
    readonly qualityBtn: (qualityLabel: string) => string;
    readonly mutedBtn: string;
    readonly audioOnBtn: string;
    readonly settingsBtn: string;
    readonly comboFrozen: string;
    readonly gamepadBadge: string;
    readonly gamepadTitle: string;
    readonly endlessDistance: (distanceM: number, bestM: number) => string;
    readonly endlessDistanceTitle: string;
    readonly returnToWorkshopBtn: string;
    readonly returnToWorkshopTitle: string;
  };
  readonly dock: {
    readonly ariaLabel: string;
    readonly pause: string;
    readonly resume: string;
    readonly start: string;
    readonly restart: string;
    readonly restartAria: string;
    readonly restartTitle: string;
    readonly exitEngine: string;
    readonly enterEngine: string;
    readonly respawnTitle: string;
    readonly respawnPrompt: string;
    readonly respawnAuto: string;
    readonly touchOn: string;
    readonly touchOff: string;
    readonly reducedMotionOn: string;
    readonly reducedMotionOff: string;
    readonly guardrailAssistOn: string;
    readonly guardrailAssistOff: string;
    readonly guardrailAssistTitle: string;
    readonly showcaseBtn: string;
    readonly showcaseTitle: string;
    readonly telemetryBtn: string;
    readonly telemetryExpandTitle: string;
    readonly telemetryCollapseTitle: string;
    readonly telemetryAria: string;
    readonly landingCount: (count: number) => string;
    readonly jumpCount: (count: number) => string;
    readonly respawnCount: (count: number) => string;
  };
  readonly controlsHint: {
    readonly moveKey: string;
    readonly moveLabel: string;
    readonly jumpKey: string;
    readonly jumpLabel: string;
    readonly restartKey: string;
    readonly restartLabel: string;
    readonly pauseKey: string;
    readonly pauseLabel: string;
  };
  readonly title: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly subtitle: string;
    readonly tagline: string;
    readonly launchFresh: string;
    readonly launchContinue: string;
    readonly stagesBadge: (unlocked: number, total: number) => string;
    readonly starsBadge: (earned: number, max: number) => string;
    readonly achievementsBadge: (unlocked: number, total: number) => string;
    readonly levelSelectBtn: string;
    readonly growthBtn: string;
    readonly settingsBtn: string;
    readonly localeToggleAria: string;
    readonly controlsFooter: string;
    readonly showcaseBtn: string;
    readonly tryChapter2Btn: string;
    readonly tryChapter2Title: string;
    readonly endlessBtn: string;
    readonly endlessTitle: string;
    readonly workshopBtn: string;
    readonly workshopTitle: string;
  };
  readonly loading: {
    readonly eyebrow: string;
    readonly title: string;
    readonly desc: string;
    readonly showcaseFallback: string;
  };
  readonly initError: {
    readonly badge: string;
    readonly title: string;
    readonly desc: string;
    readonly retryBtn: string;
    readonly exitBtn: string;
  };
  readonly exited: {
    readonly eyebrow: string;
    readonly title: string;
    readonly desc: string;
    readonly enterBtn: string;
  };
  readonly settings: {
    readonly ariaLabel: string;
    readonly title: string;
    readonly closeBtn: string;
    readonly skinsSubtitle: string;
    readonly skinLockedFallback: string;
    readonly qualitySubtitle: string;
    readonly qualityOptions: Record<QualityPreset, string>;
    readonly guardrailSubtitle: string;
    readonly guardrailLabel: string;
    readonly guardrailDesc: string;
    readonly guardrailStatusOn: string;
    readonly guardrailStatusOff: string;
    readonly sliderMaster: string;
    readonly sliderMusic: string;
    readonly sliderSfx: string;
    readonly sliderVoice: string;
    readonly touchSubtitle: string;
    readonly touchLayoutRight: string;
    readonly touchLayoutLeft: string;
    readonly touchSensitivityLabel: string;
    readonly mutedOn: string;
    readonly mutedOff: string;
    readonly voiceOn: string;
    readonly voiceOff: string;
    readonly shakeOn: string;
    readonly shakeOff: string;
    readonly hapticsUnsupported: string;
    readonly hapticsOn: string;
    readonly hapticsOff: string;
    readonly hapticsTitleSupported: string;
    readonly hapticsTitleUnsupported: string;
    readonly localeBtn: string;
    readonly telemetrySummary: (landings: number, jumps: number, respawns: number) => string;
    readonly specVersion: (version: string) => string;
  };
  readonly levelSelect: {
    readonly ariaLabel: string;
    readonly eyebrow: (total: number) => string;
    readonly title: string;
    readonly unlockedSummary: (unlocked: number, total: number) => string;
    readonly chapter1Title: string;
    readonly chapter1Subtitle: string;
    readonly chapter2Title: string;
    readonly chapter2Subtitle: string;
    readonly chapterSummary: (unlocked: number, total: number) => string;
    readonly starsAria: (stars: number) => string;
    readonly parTime: (seconds: number) => string;
    readonly coinsCount: (count: number) => string;
    readonly difficulty: string;
    readonly bestRecord: (score: number, formattedTime: string) => string;
    readonly lockedBtn: string;
    readonly currentBtn: string;
    readonly replayBtn: string;
    readonly playBtn: string;
    readonly freePlayOrbit06Btn: string;
    readonly freePlayOrbit06Title: string;
    readonly endlessBtn: string;
    readonly workshopBtn: string;
  };
  readonly growth: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly title: string;
    readonly achievementSummary: (unlocked: number, total: number) => string;
    readonly skinSummary: (unlocked: number, total: number) => string;
    readonly tabsAria: string;
    readonly tabAchievements: (total: number) => string;
    readonly tabSkins: (total: number) => string;
    readonly achievementsPanelAria: string;
    readonly skinsPanelAria: string;
    readonly statsAria: string;
    readonly statCoins: string;
    readonly statClears: string;
    readonly statCombo: string;
    readonly statPortals: string;
    readonly badgeUnlocked: string;
    readonly badgeLocked: string;
    readonly badgeEquipped: string;
    readonly badgeSkinUnlocked: string;
    readonly badgeSkinPending: string;
    readonly skinUnlockCondition: (requirement: string) => string;
    readonly skinLockedHint: string;
    readonly equipNow: string;
    readonly footerNote: string;
    readonly resetSaveBtn: string;
    readonly resetConfirmWarning: string;
    readonly resetConfirmBtn: string;
    readonly categories: Record<AchievementDefinition['category'], string>;
  };
  readonly pause: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly title: (levelName: string) => string;
    readonly desc: string;
    readonly statScore: string;
    readonly statElapsed: string;
    readonly statCoins: string;
    readonly statCombo: string;
    readonly resumeBtn: string;
    readonly restartBtn: string;
    readonly levelSelectBtn: string;
    readonly titleScreenBtn: string;
    readonly exitBtn: string;
  };
  readonly failure: {
    readonly ariaLabel: string;
    readonly reasons: Record<FailReason, string>;
    readonly infiniteRetrySuffix: string;
    readonly title: string;
    readonly descWithCheckpoint: string;
    readonly descFresh: string;
    readonly statProgress: string;
    readonly statScore: string;
    readonly statCoins: string;
    readonly statDeaths: string;
    readonly continueCheckpointBtn: string;
    readonly retryNowBtn: string;
    readonly restartLevelBtn: string;
  };
  readonly settlement: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly newRecordBadge: string;
    readonly title: (levelName: string) => string;
    readonly campaignClearNote: string;
    readonly starsAria: (stars: number) => string;
    readonly statScore: string;
    readonly statTime: string;
    readonly statMaxCombo: string;
    readonly statDeaths: string;
    readonly nextLevelBtn: (nextLevelName: string) => string;
    readonly playAgainBtn: string;
    readonly levelSelectBtn: string;
    readonly starCompletedLabel: string;
    readonly starCompletedDetail: string;
    readonly starCollectionLabel: string;
    readonly starMasteryLabel: (parSeconds: number) => string;
    readonly starMasteryDetail: (deaths: number, seconds: string) => string;
  };
  readonly splitDelta: {
    readonly ariaLabel: string;
    readonly checkpointLabel: string;
    readonly firstSplitBadge: string;
    readonly aheadLabel: string;
    readonly behindLabel: string;
    readonly evenLabel: string;
  };
  readonly achievementToast: {
    readonly unlockedPrefix: string;
    readonly closeAria: string;
  };
  readonly saveNotice: {
    readonly warningTag: string;
    readonly infoTag: string;
    readonly closeAria: string;
    readonly dismissBtn: string;
    readonly resetNotice: string;
  };
  readonly compat: {
    readonly badge: string;
    readonly title: string;
    readonly subtitle: string;
    readonly statusListAria: string;
    readonly webgl2Label: string;
    readonly wasmLabel: string;
    readonly supported: string;
    readonly unsupported: string;
    readonly tipsTitle: string;
    readonly tips: readonly [string, string, string];
    readonly recheckBtn: string;
  };
  readonly touch: {
    readonly controlsAria: string;
    readonly joystickAria: string;
    readonly joystickValueText: string;
    readonly jumpAria: string;
    readonly jumpLabel: string;
    readonly dashAria: string;
    readonly dashLabel: string;
  };
  readonly camera: {
    readonly presets: Record<CameraPresetId, string>;
    readonly dockBtn: (presetLabel: string) => string;
    readonly dockTitle: string;
    readonly settingsSubtitle: string;
  };
  readonly ability: {
    readonly hudAria: string;
    readonly speedUnit: string;
    readonly dashReady: string;
    readonly dashRecharging: string;
    readonly dashKeyHint: string;
    readonly magnetBadge: (secondsText: string) => string;
    readonly shieldBadge: string;
  };
  readonly endless: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly title: string;
    readonly subtitle: string;
    readonly dailyBadge: string;
    readonly dailyTitle: string;
    readonly dailyDesc: string;
    readonly dailySeedLabel: string;
    readonly dailyBestDistance: string;
    readonly dailyBestScore: string;
    readonly startDailyBtn: string;
    readonly freeBadge: string;
    readonly freeTitle: string;
    readonly freeDesc: string;
    readonly themeLabel: string;
    readonly themes: Record<MusicThemeId, string>;
    readonly seedLabel: string;
    readonly seedPlaceholder: string;
    readonly randomSeedBtn: string;
    readonly allTimeBestDistance: string;
    readonly allTimeBestScore: string;
    readonly totalRunsLabel: string;
    readonly startFreeBtn: string;
    readonly footerNote: string;
  };
  readonly workshop: {
    readonly ariaLabel: string;
    readonly eyebrow: string;
    readonly title: string;
    readonly levelNameAria: string;
    readonly levelNamePlaceholder: string;
    readonly templateAria: string;
    readonly templateStarterSpeedway: string;
    readonly templatePinballPlaza: string;
    readonly undoBtn: string;
    readonly redoBtn: string;
    readonly saveBtn: string;
    readonly savedToast: string;
    readonly shareBtn: string;
    readonly playtestBtn: string;
    readonly statusValid: string;
    readonly statusErrors: (count: number) => string;
    readonly paletteTitle: string;
    readonly sectionPlatforms: string;
    readonly sectionPadsPickups: string;
    readonly sectionHazards: string;
    readonly sectionSaved: string;
    readonly toolBox: string;
    readonly toolRamp: string;
    readonly toolMoving: string;
    readonly toolCollapsing: string;
    readonly toolBoost: string;
    readonly toolJump: string;
    readonly toolCoin: string;
    readonly toolMagnet: string;
    readonly toolShield: string;
    readonly toolCheckpoint: string;
    readonly toolBumper: string;
    readonly toolSpinner: string;
    readonly toolLaser: string;
    readonly noSavedLevels: string;
    readonly loadSavedBtn: string;
    readonly deleteSavedBtn: string;
    readonly canvasAria: string;
    readonly canvasHint: string;
    readonly legendSpawn: string;
    readonly legendGoal: string;
    readonly legendGuardrail: string;
    readonly zoomOutTitle: string;
    readonly zoomInTitle: string;
    readonly resetViewBtn: string;
    readonly inspectorTitle: string;
    readonly noSelectionHint: string;
    readonly itemTypes: {
      readonly spawn: string;
      readonly goal: string;
      readonly box: string;
      readonly ramp: string;
      readonly moving: string;
      readonly collapsing: string;
      readonly boost: string;
      readonly jump: string;
      readonly coin: string;
      readonly magnet: string;
      readonly shield: string;
      readonly checkpoint: string;
      readonly bumper: string;
      readonly spinner: string;
      readonly laser: string;
    };
    readonly fieldId: string;
    readonly fieldPosX: string;
    readonly fieldPosY: string;
    readonly fieldPosZ: string;
    readonly fieldWidth: string;
    readonly fieldHeight: string;
    readonly fieldDepth: string;
    readonly fieldRadius: string;
    readonly fieldGuardrails: string;
    readonly guardrailModes: Record<GuardrailSideMode, string>;
    readonly fieldArmLength: string;
    readonly fieldAngularSpeed: string;
    readonly fieldLaserWidth: string;
    readonly fieldBoostSpeed: string;
    readonly fieldLaunchY: string;
    readonly fieldParSeconds: string;
    readonly fieldFallY: string;
    readonly fieldGravityY: string;
    readonly deleteItemBtn: string;
    readonly levelSettingsTitle: string;
    readonly validationErrorsTitle: string;
    readonly shareTitle: string;
    readonly shareCodeLabel: string;
    readonly copyCodeBtn: string;
    readonly copiedCodeBtn: string;
    readonly importLabel: string;
    readonly importPlaceholder: string;
    readonly importBtn: string;
    readonly importSuccess: string;
    readonly importFailedPrefix: string;
  };
  readonly levels: Record<string, LocalizedLevelCopy>;
  readonly mechanics: Record<string, string>;
  readonly skins: Record<string, LocalizedSkinCopy>;
  readonly achievements: Record<AchievementId, LocalizedAchievementCopy>;
}

const ZH_CN: UiTranslationDictionary = {
  common: {
    back: '返回',
    close: '关闭',
    cancel: '取消',
    starroam: 'STARROAM',
  },
  hud: {
    defaultSubtitle: '星际启航',
    phaseLabels: {
      loading: '装载中…',
      ready: '已就绪',
      playing: '挑战中',
      paused: '已暂停',
      failed: '挑战中断',
      completed: '已通关',
      disposed: '已退出',
    },
    qualityLabels: {
      low: '低',
      medium: '中',
      high: '高',
    },
    comboTierLabels: {
      0: '连击蓄势',
      1: 'Nice!',
      2: '太棒了!',
      3: '势不可挡!',
      4: '超神连击!',
      5: '传奇时刻!',
    },
    levelSelectBtn: '选关',
    levelSelectTitle: '打开星际航图与进度解锁',
    growthBtn: '成就',
    growthTitle: '打开成长档案：查看 10 项成就与 6 款能量球皮肤',
    metricsAria: '实时战况',
    progressTitle: (pct) => `当前赛道进度 ${pct}%`,
    progressAria: (pct) => `赛道进度 ${pct}%`,
    scoreLabel: 'SCORE',
    scoreTitle: '当前总得分',
    timerTitle: '游戏模拟时钟 (10Hz)',
    coinsTitle: '已收集金币',
    checkpointBadge: '✓ 检查点',
    checkpointTitle: '已激活检查点',
    cycleSkinTitle: (skinLabel) => `切换主角球皮肤：${skinLabel}`,
    cycleQualityTitle: '切换画质预设（低 / 中 / 高）',
    qualityBtn: (qualityLabel) => `画质：${qualityLabel}`,
    mutedBtn: '静音中',
    audioOnBtn: '音效：开',
    settingsBtn: '音画设置',
    comboFrozen: '已冻结',
    gamepadBadge: '🎮 手柄',
    gamepadTitle: '已连接游戏手柄，支持左摇杆/十字键移动与 A 键跳跃',
    endlessDistance: (distanceM, bestM) => `航程 ${distanceM}m · 最佳 ${bestM}m`,
    endlessDistanceTitle: '无尽航线实时里程与历史最佳距离',
    returnToWorkshopBtn: '🛠 返回工坊',
    returnToWorkshopTitle: '结束试玩并返回关卡工坊继续编辑',
  },
  dock: {
    ariaLabel: '游戏控制栏',
    pause: '暂停',
    resume: '继续',
    start: '开始',
    restart: '重新开始',
    restartAria: '重新开始（重新下落）',
    restartTitle: '重新开始本关（快捷键 R）',
    exitEngine: '退出引擎',
    enterEngine: '进入引擎',
    respawnTitle: '切换跌落处理模式：无缝重生或弹出失败结算',
    respawnPrompt: '失败：结算弹窗',
    respawnAuto: '失败：无缝重生',
    touchOn: '触控：开',
    touchOff: '触控：关',
    reducedMotionOn: '动态效果：已减弱',
    reducedMotionOff: '动态效果：标准',
    guardrailAssistOn: '护轨：开',
    guardrailAssistOff: '护轨：关',
    guardrailAssistTitle: '开启或关闭赛道边缘全息能量护轨，防止球体从左右边缘滑落',
    showcaseBtn: '资产展台',
    showcaseTitle: '打开固定相机核心资产验收展台',
    telemetryBtn: '遥测',
    telemetryExpandTitle: '展开运行遥测数据',
    telemetryCollapseTitle: '收起运行遥测数据',
    telemetryAria: '物理遥测',
    landingCount: (count) => `着陆 ${count}`,
    jumpCount: (count) => `跳跃 ${count}`,
    respawnCount: (count) => `重生 ${count}`,
  },
  controlsHint: {
    moveKey: 'WASD',
    moveLabel: '/ 方向键移动',
    jumpKey: '空格',
    jumpLabel: '跳跃',
    restartKey: 'R',
    restartLabel: '重开',
    pauseKey: 'Esc',
    pauseLabel: '暂停',
  },
  title: {
    ariaLabel: '星际漫游主界面',
    eyebrow: '3D ORBITAL PHYSICS · HAVOK V2',
    subtitle: '星球漫游 · 穿越深空霓虹轨道',
    tagline: '驾驭能量球飞跃星际断桥、激光闸门与跃迁星门，追逐零失误三星与个人最快幽灵纪录。',
    launchFresh: '立即启航',
    launchContinue: '继续航程',
    stagesBadge: (unlocked, total) => `航图 ${unlocked}/${total}`,
    starsBadge: (earned, max) => `★ ${earned}/${max}`,
    achievementsBadge: (unlocked, total) => `成就 ${unlocked}/${total}`,
    levelSelectBtn: '星际航图',
    growthBtn: '成就与皮肤',
    settingsBtn: '音画设置',
    localeToggleAria: '切换界面语言（中文 / English）',
    controlsFooter: 'WASD / 方向键 / 手柄 / 触控 · 空格跳跃 · Shift 冲刺 · C 视角 · R 重开',
    showcaseBtn: '资产展台',
    tryChapter2Btn: '⚡ 自由试玩：霓虹高速',
    tryChapter2Title: '直接体验第二章「霓虹高速」与新道具，不改变主线关卡解锁进度',
    endlessBtn: '∞ 无尽星海',
    endlessTitle: '开启每日种子挑战或自定义主题无尽程序化星际航线',
    workshopBtn: '🛠 关卡工坊',
    workshopTitle: '在浏览器蓝图工作室自建关卡、生成分享码并一键 3D 试玩',
  },
  loading: {
    eyebrow: 'INITIALIZING BABYLON + HAVOK',
    title: '正在装载物理与轨道场景',
    desc: '正在初始化 WebGL 引擎与 Havok Physics V2 WASM 模块，完成后可使用 WASD/方向键与空格或触屏操控能量球。',
    showcaseFallback: '正在按需加载核心资产展台…',
  },
  initError: {
    badge: '物理 / 渲染初始化失败 · 未降级',
    title: '无法启动 3D 物理引擎',
    desc: 'StarRoam 需要 WebGL2 与 Havok WASM 物理运行时才能正常游玩，系统不会静默降级为无物理模式。',
    retryBtn: '重试初始化',
    exitBtn: '退出画布',
  },
  exited: {
    eyebrow: 'SESSION DISPOSED',
    title: '引擎会话已完整销毁',
    desc: 'Canvas 宿主、渲染循环、物理刚体与输入监听器已全部释放。点击下方按钮重新进入 3D 轨道场景。',
    enterBtn: '进入轨道场景',
  },
  settings: {
    ariaLabel: '音效与反馈设置',
    title: '音画与情绪设置',
    closeBtn: '收起',
    skinsSubtitle: '能量球皮肤（统一 GLB 实时切换）',
    skinLockedFallback: '满足条件解锁',
    qualitySubtitle: '画面品质预设',
    qualityOptions: {
      low: '低画质',
      medium: '中画质',
      high: '高画质',
    },
    guardrailSubtitle: '防掉落辅助',
    guardrailLabel: '边缘护轨辅助',
    guardrailDesc: '开启后在赛道两侧部署全息能量护轨，有效防止球体从左右边缘滚动掉落。',
    guardrailStatusOn: '已开启',
    guardrailStatusOff: '已关闭',
    sliderMaster: '主音量',
    sliderMusic: '音乐',
    sliderSfx: '音效',
    sliderVoice: '语音',
    touchSubtitle: '触控布局与灵敏度',
    touchLayoutRight: '右手跳跃',
    touchLayoutLeft: '左手跳跃（镜像）',
    touchSensitivityLabel: '灵敏度',
    mutedOn: '全局静音：已开启',
    mutedOff: '全局静音：关闭',
    voiceOn: '机器人语音：开',
    voiceOff: '机器人语音：关',
    shakeOn: '镜头震动：开',
    shakeOff: '镜头震动：关',
    hapticsUnsupported: '触屏震动：不支持',
    hapticsOn: '触屏震动：开',
    hapticsOff: '触屏震动：关',
    hapticsTitleSupported: '开启或关闭触屏震动反馈',
    hapticsTitleUnsupported: '当前浏览器不支持触屏震动 API',
    localeBtn: '提示语言：中文',
    telemetrySummary: (landings, jumps, respawns) =>
      `本局遥测：着陆 ${landings} · 跳跃 ${jumps} · 重生 ${respawns}`,
    specVersion: (version) => `规范 v${version}`,
  },
  levelSelect: {
    ariaLabel: '星际航图关卡选择',
    eyebrow: (total) => `ORBIT CAMPAIGN · ${total} STAGES`,
    title: '星际航图 · 选择关卡',
    unlockedSummary: (unlocked, total) => `已解锁 ${unlocked} / ${total}`,
    chapter1Title: '第一章 · 星际启航 (1–5)',
    chapter1Subtitle: '经典星际轨道 · 基础跳跃与核心机关',
    chapter2Title: '第二章 · 深空进阶 (6–8)',
    chapter2Subtitle: '长距赛道 · 能量护轨 · 加速带 · 弹跳垫 · 弹射柱',
    chapterSummary: (unlocked, total) => `${unlocked}/${total} 已解锁`,
    starsAria: (stars) => `最佳星级 ${stars} / 3`,
    parTime: (seconds) => `目标 ${seconds}s`,
    coinsCount: (count) => `金币 ${count}`,
    difficulty: '难度',
    bestRecord: (score, formattedTime) => `最佳 ${score} · ${formattedTime}`,
    lockedBtn: '通关上一关解锁',
    currentBtn: '当前关卡 · 重开',
    replayBtn: '再次挑战',
    playBtn: '开始挑战',
    freePlayOrbit06Btn: '⚡ 自由试玩：霓虹高速',
    freePlayOrbit06Title: '直接试玩第二章「霓虹高速」（不改变主线关卡解锁进度）',
    endlessBtn: '∞ 无尽模式',
    workshopBtn: '🛠 关卡工坊',
  },
  growth: {
    ariaLabel: '星际成长图鉴与能量球皮肤',
    eyebrow: 'ORBIT PROGRESSION · ARCHIVE & WARDROBE',
    title: '成长档案 · 成就与皮肤',
    achievementSummary: (unlocked, total) => `已达成 ${unlocked} / ${total}`,
    skinSummary: (unlocked, total) => `已解锁 ${unlocked} / ${total}`,
    tabsAria: '成长档案分类',
    tabAchievements: (total) => `成就图鉴（${total} 项）`,
    tabSkins: (total) => `能量球皮肤（${total} 款）`,
    achievementsPanelAria: '成就图鉴',
    skinsPanelAria: '能量球皮肤',
    statsAria: '累计生涯统计',
    statCoins: '总金币',
    statClears: '总通关',
    statCombo: '最高连击',
    statPortals: '传送次数',
    badgeUnlocked: '已达成',
    badgeLocked: '未解锁',
    badgeEquipped: '当前装备',
    badgeSkinUnlocked: '已解锁',
    badgeSkinPending: '待解锁',
    skinUnlockCondition: (requirement) => `解锁条件：${requirement}`,
    skinLockedHint: '达成下方解锁条件即可装备',
    equipNow: '立即装备',
    footerNote: '关卡进度、成就记录与皮肤解锁均自动保存在本地浏览器',
    resetSaveBtn: '重置本地存档',
    resetConfirmWarning: '确定清空全部进度与成就？',
    resetConfirmBtn: '确认重置存档',
    categories: {
      milestone: '里程碑',
      collection: '收集',
      skill: '技巧',
      campaign: '航图',
    },
  },
  pause: {
    ariaLabel: '游戏已暂停',
    eyebrow: 'PAUSED · CLOCK & COMBO FROZEN',
    title: (levelName) => `暂停中 · ${levelName}`,
    desc: '物理模拟、游戏时钟与连击倒计时已冻结。按 Esc / P 或点击下方按钮可继续挑战。',
    statScore: '当前得分',
    statElapsed: '已用时间',
    statCoins: '金币收集',
    statCombo: '当前连击',
    resumeBtn: '恢复挑战',
    restartBtn: '重新开始',
    levelSelectBtn: '选择关卡',
    titleScreenBtn: '返回主界面',
    exitBtn: '退出画布',
  },
  failure: {
    ariaLabel: '挑战失败结算',
    reasons: {
      hazard: '触碰危险机关',
      fall: '跌落星际轨道',
    },
    infiniteRetrySuffix: ' · 无限重试',
    title: '能量球脱离轨道',
    descWithCheckpoint: '已激活中途检查点：继续挑战将保留已收集金币与当前得分，连击已重置。',
    descFresh: '再试一次，你可以的！立即重试可无等待重新出发，或重开清空计数。',
    statProgress: '赛道进度',
    statScore: '当前得分',
    statCoins: '已收金币',
    statDeaths: '累计死亡',
    continueCheckpointBtn: '从检查点继续',
    retryNowBtn: '立即重试',
    restartLevelBtn: '重开本关',
  },
  settlement: {
    ariaLabel: '关卡通关结算',
    eyebrow: 'PORTAL REACHED · LEVEL COMPLETE',
    newRecordBadge: '★ 新纪录！',
    title: (levelName) => `关卡通关 · ${levelName}`,
    campaignClearNote: '★ 恭喜完成星际启航全部 8 关挑战！可随时重玩刷新三星与纪录。',
    starsAria: (stars) => `获得 ${stars} 颗星（满分 3 星）`,
    statScore: '最终得分',
    statTime: '通关用时',
    statMaxCombo: '最高连击',
    statDeaths: '死亡次数',
    nextLevelBtn: (nextLevelName) => `下一关：${nextLevelName}`,
    playAgainBtn: '再玩一次',
    levelSelectBtn: '选择关卡',
    starCompletedLabel: '抵达终点',
    starCompletedDetail: '成功穿越轨道传送门',
    starCollectionLabel: '金币收集 ≥ 80%',
    starMasteryLabel: (parSeconds) => `零死亡且 ≤ ${parSeconds}s`,
    starMasteryDetail: (deaths, seconds) => `死亡 ${deaths} 次 · 用时 ${seconds}s`,
  },
  splitDelta: {
    ariaLabel: '检查点分段差值',
    checkpointLabel: '检查点分段',
    firstSplitBadge: '首次分段',
    aheadLabel: '领先 PB',
    behindLabel: '落后 PB',
    evenLabel: '持平 PB',
  },
  achievementToast: {
    unlockedPrefix: '成就解锁 · ',
    closeAria: '关闭成就提示',
  },
  saveNotice: {
    warningTag: '存档异常提示',
    infoTag: '存档同步提示',
    closeAria: '关闭存档提示',
    dismissBtn: '知道了',
    resetNotice: '已重置本地存档并恢复默认进度。',
  },
  compat: {
    badge: '运行环境兼容性检测未通过',
    title: '当前浏览器环境不支持 3D 物理运行',
    subtitle:
      'StarRoam 星球漫游需要同时具备 WebGL2 图形上下文与 WebAssembly（Havok 物理引擎）支持，已阻止不完整初始化以避免画布崩溃。',
    statusListAria: '运行环境能力状态',
    webgl2Label: 'WebGL2：',
    wasmLabel: 'WebAssembly：',
    supported: '支持',
    unsupported: '不支持',
    tipsTitle: '排查建议',
    tips: [
      '开启硬件加速：在浏览器设置 → 系统设置中启用“使用图形加速 / 硬件加速”并重启浏览器。',
      '更新至最新版 Chrome / Edge / Safari 浏览器，确保显卡驱动处于可用状态。',
      '关闭禁用 WebGL 或拦截 WebAssembly 的浏览器扩展与隐私防护策略后重试。',
    ],
    recheckBtn: '重新检测环境',
  },
  touch: {
    controlsAria: '触屏操控区',
    joystickAria: '方向摇杆',
    joystickValueText: '方向控制',
    jumpAria: '跳跃',
    jumpLabel: 'JUMP',
    dashAria: '能量冲刺',
    dashLabel: 'DASH',
  },
  camera: {
    presets: {
      standard: '标准',
      wide: '广角',
      racer: '竞速',
    },
    dockBtn: (presetLabel) => `视角：${presetLabel}`,
    dockTitle: '切换相机视角预设（快捷键 C：标准 / 广角 / 竞速）',
    settingsSubtitle: '相机视角预设（快捷键 C）',
  },
  ability: {
    hudAria: '实时速度与技能状态',
    speedUnit: 'm/s',
    dashReady: '冲刺就绪',
    dashRecharging: '充能中',
    dashKeyHint: 'Shift',
    magnetBadge: (secondsText) => `磁铁 ${secondsText}s`,
    shieldBadge: '护盾就绪',
  },
  endless: {
    ariaLabel: '无尽星海高速中心',
    eyebrow: 'ENDLESS COSMIC HIGHWAY · PROCEDURAL SEED',
    title: '无尽星海航线',
    subtitle: '护轨高速段、加速带与弹跳阵程序化无缝拼接，挑战每日统一种子或定制专属主题航线。',
    dailyBadge: 'DAILY SEED',
    dailyTitle: '每日星海挑战',
    dailyDesc: '全球同步今日日期种子赛道，每天一次全新程序化布局，刷新当日最高航程与积分纪录。',
    dailySeedLabel: '今日种子',
    dailyBestDistance: '今日最佳航程',
    dailyBestScore: '今日最佳得分',
    startDailyBtn: '▶ 开启今日挑战',
    freeBadge: 'FREE RUN',
    freeTitle: '自由无尽航线',
    freeDesc: '自选星际视觉主题与种子口令，随时生成高燃护轨长途冲刺赛道。',
    themeLabel: '赛道主题',
    themes: {
      orbit: '星际',
      hyperway: '霓虹高速',
      crystal: '水晶冰原',
      zerog: '失重星环',
    },
    seedLabel: '自定义种子（可选）',
    seedPlaceholder: '留空自动随机，或输入任意口令…',
    randomSeedBtn: '🎲 随机',
    allTimeBestDistance: '历史最佳航程',
    allTimeBestScore: '历史最高得分',
    totalRunsLabel: '累计出航',
    startFreeBtn: '▶ 启动自由航线',
    footerNote: '航程与最高分记录自动写入本地存档 · 掉落或退出时自动结算纪录',
  },
  workshop: {
    ariaLabel: '星际关卡工坊蓝图工作室',
    eyebrow: 'LEVEL WORKSHOP · BLUEPRINT STUDIO',
    title: '关卡工坊',
    levelNameAria: '自定义关卡名称',
    levelNamePlaceholder: '输入自定义关卡名称…',
    templateAria: '切换起步模板',
    templateStarterSpeedway: '入门加速赛道',
    templatePinballPlaza: '弹射弹珠广场',
    undoBtn: '撤销',
    redoBtn: '重做',
    saveBtn: '保存本地',
    savedToast: '已保存至本地工坊列表',
    shareBtn: '分享码 / JSON',
    playtestBtn: '▶ 一键试玩',
    statusValid: '校验通过',
    statusErrors: (count) => `${count} 项校验错误`,
    paletteTitle: '机关组件库',
    sectionPlatforms: '轨道平台',
    sectionPadsPickups: '交互与道具',
    sectionHazards: '障碍机关',
    sectionSaved: '已保存关卡',
    toolBox: '直轨',
    toolRamp: '斜坡',
    toolMoving: '移动台',
    toolCollapsing: '碎裂板',
    toolBoost: '加速带',
    toolJump: '弹跳垫',
    toolCoin: '金币',
    toolMagnet: '磁铁',
    toolShield: '护盾',
    toolCheckpoint: '检查点',
    toolBumper: '弹射柱',
    toolSpinner: '旋转杆',
    toolLaser: '激光门',
    noSavedLevels: '暂无本地保存关卡，点击顶部「保存本地」即可存档。',
    loadSavedBtn: '载入',
    deleteSavedBtn: '删除',
    canvasAria: '2D 俯视关卡蓝图画布',
    canvasHint: '点击选中元素，直接拖拽调整 X / Z 坐标（1m 网格吸附）',
    legendSpawn: 'S 出生点',
    legendGoal: 'G 终点星门',
    legendGuardrail: '青色边线=能量护轨',
    zoomOutTitle: '缩小蓝图',
    zoomInTitle: '放大蓝图',
    resetViewBtn: '重置视角',
    inspectorTitle: '属性检视器',
    noSelectionHint: '点击画布中任意平台、道具或机关即可微调坐标、尺寸与护轨。',
    itemTypes: {
      spawn: '出生点 (Spawn)',
      goal: '终点星门 (Goal)',
      box: '直轨平台',
      ramp: '斜坡平台',
      moving: '移动平台',
      collapsing: '碎裂踏板',
      boost: '加速带',
      jump: '弹跳垫',
      coin: '星际金币',
      magnet: '金币磁铁',
      shield: '能量护盾',
      checkpoint: '检查点',
      bumper: '弹射柱',
      spinner: '旋转扫杆',
      laser: '周期激光门',
    },
    fieldId: '实体 ID',
    fieldPosX: '位置 X',
    fieldPosY: '位置 Y',
    fieldPosZ: '位置 Z',
    fieldWidth: '宽度 W',
    fieldHeight: '高度 H',
    fieldDepth: '长度 D',
    fieldRadius: '半径 R',
    fieldGuardrails: '能量护轨',
    guardrailModes: {
      none: '无',
      both: '双侧',
      left: '左侧',
      right: '右侧',
    },
    fieldArmLength: '扫臂长度',
    fieldAngularSpeed: '角速度',
    fieldLaserWidth: '闸门宽度',
    fieldBoostSpeed: '加速目标速度',
    fieldLaunchY: '弹跳初速 Y',
    fieldParSeconds: '目标用时 (s)',
    fieldFallY: '跌落高度 fallY',
    fieldGravityY: '重力 Y',
    deleteItemBtn: '删除选中元素',
    levelSettingsTitle: '关卡全局参数',
    validationErrorsTitle: 'Zod 实时校验问题',
    shareTitle: '关卡分享码 & JSON 导入导出',
    shareCodeLabel: '当前关卡分享码 (SR1:)',
    copyCodeBtn: '复制分享码',
    copiedCodeBtn: '已复制 ✓',
    importLabel: '粘贴 SR1: 分享码或完整关卡 JSON',
    importPlaceholder: '粘贴 SR1:... 分享码或 JSON 文本后点击导入…',
    importBtn: '验证并导入',
    importSuccess: '导入成功，已通过 Zod 严格校验！',
    importFailedPrefix: '导入失败：',
  },
  levels: {
    'orbit-01': {
      name: '星际起点',
      subtitle: '宽路 · 基础跳跃 · 低速旋转杆',
    },
    'orbit-02': {
      name: '悬空之路',
      subtitle: 'S 弯 · 窄路 · 斜坡 · 安全/高奖励双分支',
    },
    'orbit-03': {
      name: '旋转危机',
      subtitle: '交错扫杆 · 可预判周期激光 · 节奏窗口',
    },
    'orbit-04': {
      name: '极限跳跃',
      subtitle: '断桥 · 升降台 · 移动平台 · 连续落点',
    },
    'orbit-05': {
      name: '星际穿越',
      subtitle: '传送门 · 组合机关 · 风险奖励捷径分支',
    },
    'orbit-06': {
      name: '霓虹高速',
      subtitle: '能量护轨 · 加速带 · 弹跳垫 · 弹射柱',
    },
    'orbit-07': {
      name: '水晶冰原',
      subtitle: '冰面低阻 · 护轨弯道 · 碎裂踏板 · 弹跳连环',
    },
    'orbit-08': {
      name: '失重星环',
      subtitle: '低重力飞跃 · 能量护轨 · 弹射阵 · 全机关终章',
    },
  },
  mechanics: {
    基础跳跃: '基础跳跃',
    斜坡: '斜坡',
    升降台: '升降台',
    移动平台: '移动平台',
    旋转扫杆: '旋转扫杆',
    周期激光: '周期激光',
    传送门: '传送门',
    能量护轨: '能量护轨',
    护轨: '能量护轨',
    边缘护轨: '边缘护轨',
    护轨弯道: '护轨弯道',
    加速带: '加速带',
    弹跳垫: '弹跳垫',
    弹跳连环: '弹跳连环',
    弹射柱: '弹射柱',
    弹射阵: '弹射阵',
    碎裂踏板: '碎裂踏板',
    碎裂平台: '碎裂平台',
    冰面低阻: '冰面低阻',
    低重力: '低重力',
    低重力飞跃: '低重力飞跃',
    全机关终章: '全机关终章',
  },
  skins: {
    'classic-blue': { label: '经典蓝', requirement: '默认解锁' },
    'nebula-violet': { label: '星云紫', requirement: '默认解锁' },
    'energy-gold': { label: '能量金', requirement: '通关第 1 关「星际起点」解锁' },
    'aurora-green': { label: '极光绿', requirement: '累计获得 6 颗星解锁' },
    'flame-red': { label: '火焰红', requirement: '单局达成 5 连击解锁' },
    'ice-white': { label: '冰晶白', requirement: '通关全部 8 关解锁' },
  },
  achievements: {
    'first-clear': { title: '初入星海', description: '首次通关任意星际关卡' },
    'coin-collector': { title: '星币猎手', description: '累计收集满 30 枚星际金币' },
    'all-coins-stage': { title: '颗粒归仓', description: '在任意关卡中实现 100% 全金币收集通关' },
    'zero-death-clear': { title: '零失误航行', description: '以 0 死亡通关任意关卡' },
    'speed-runner': { title: '光速巡航', description: '在目标时间内 0 死亡通关并达成 3 星评价' },
    'combo-master-5': { title: '节奏大师', description: '单局达成 5 连击以上' },
    'combo-legend-10': { title: '势不可挡', description: '单局达成 10 连击以上' },
    'portal-voyager': { title: '星门旅者', description: '成功穿越一次星际跃迁传送门' },
    'star-hunter-9': { title: '星辰收集者', description: '在星际航图中累计获得 9 颗星' },
    'campaign-conqueror': { title: '银河征服者', description: '通关全部 8 座星际关卡' },
  },
};

const EN_US: UiTranslationDictionary = {
  common: {
    back: 'Back',
    close: 'Close',
    cancel: 'Cancel',
    starroam: 'STARROAM',
  },
  hud: {
    defaultSubtitle: 'Starlight Voyage',
    phaseLabels: {
      loading: 'Loading…',
      ready: 'Ready',
      playing: 'Playing',
      paused: 'Paused',
      failed: 'Interrupted',
      completed: 'Cleared',
      disposed: 'Exited',
    },
    qualityLabels: {
      low: 'Low',
      medium: 'Med',
      high: 'High',
    },
    comboTierLabels: {
      0: 'Building',
      1: 'Nice!',
      2: 'Great!',
      3: 'Unstoppable!',
      4: 'Supernova!',
      5: 'Legendary!',
    },
    levelSelectBtn: 'Stages',
    levelSelectTitle: 'Open Star Chart & stage unlock progress',
    growthBtn: 'Archive',
    growthTitle: 'Open Archive: 10 achievements & 6 energy ball skins',
    metricsAria: 'Live telemetry',
    progressTitle: (pct) => `Track progress ${pct}%`,
    progressAria: (pct) => `Track progress ${pct}%`,
    scoreLabel: 'SCORE',
    scoreTitle: 'Total score',
    timerTitle: 'Simulation clock (10Hz)',
    coinsTitle: 'Coins collected',
    checkpointBadge: '✓ Checkpoint',
    checkpointTitle: 'Active checkpoint',
    cycleSkinTitle: (skinLabel) => `Switch ball skin: ${skinLabel}`,
    cycleQualityTitle: 'Cycle graphics quality (Low / Med / High)',
    qualityBtn: (qualityLabel) => `Quality: ${qualityLabel}`,
    mutedBtn: 'Muted',
    audioOnBtn: 'Audio: On',
    settingsBtn: 'Settings',
    comboFrozen: 'Frozen',
    gamepadBadge: '🎮 GAMEPAD',
    gamepadTitle: 'Gamepad connected: Left Stick / D-Pad to steer, A to jump',
    endlessDistance: (distanceM, bestM) => `${distanceM}m · PB ${bestM}m`,
    endlessDistanceTitle: 'Live Endless Highway distance & personal best',
    returnToWorkshopBtn: '🛠 Back to Workshop',
    returnToWorkshopTitle: 'Return to Level Workshop Studio to continue editing',
  },
  dock: {
    ariaLabel: 'Game controls',
    pause: 'Pause',
    resume: 'Resume',
    start: 'Start',
    restart: 'Restart',
    restartAria: 'Restart stage',
    restartTitle: 'Restart stage (Shortcut R)',
    exitEngine: 'Exit Engine',
    enterEngine: 'Enter Engine',
    respawnTitle: 'Toggle fall mode: instant respawn or failure overlay',
    respawnPrompt: 'Fall: Prompt',
    respawnAuto: 'Fall: Instant',
    touchOn: 'Touch: On',
    touchOff: 'Touch: Off',
    reducedMotionOn: 'Motion: Reduced',
    reducedMotionOff: 'Motion: Standard',
    guardrailAssistOn: 'Rails: On',
    guardrailAssistOff: 'Rails: Off',
    guardrailAssistTitle:
      'Toggle holographic side energy guardrails along tracks to prevent rolling off left or right edges',
    showcaseBtn: 'Showcase',
    showcaseTitle: 'Open fixed-camera core asset showcase',
    telemetryBtn: 'Telemetry',
    telemetryExpandTitle: 'Expand runtime telemetry',
    telemetryCollapseTitle: 'Collapse runtime telemetry',
    telemetryAria: 'Physics telemetry',
    landingCount: (count) => `Land ${count}`,
    jumpCount: (count) => `Jump ${count}`,
    respawnCount: (count) => `Respawn ${count}`,
  },
  controlsHint: {
    moveKey: 'WASD',
    moveLabel: '/ Arrows Move',
    jumpKey: 'Space',
    jumpLabel: 'Jump',
    restartKey: 'R',
    restartLabel: 'Restart',
    pauseKey: 'Esc',
    pauseLabel: 'Pause',
  },
  title: {
    ariaLabel: 'StarRoam Title Screen',
    eyebrow: '3D ORBITAL PHYSICS · HAVOK V2',
    subtitle: 'Starlight Orbital Physics Voyage',
    tagline:
      'Pilot your energy orb across orbital gaps, timed lasers, and warp portals — chase flawless 3-star clears and race your personal-best ghost.',
    launchFresh: 'Launch Voyage',
    launchContinue: 'Continue Voyage',
    stagesBadge: (unlocked, total) => `Stages ${unlocked}/${total}`,
    starsBadge: (earned, max) => `★ ${earned}/${max}`,
    achievementsBadge: (unlocked, total) => `Archive ${unlocked}/${total}`,
    levelSelectBtn: 'Star Chart',
    growthBtn: 'Archive & Skins',
    settingsBtn: 'Settings',
    localeToggleAria: 'Switch language (Chinese / English)',
    controlsFooter: 'WASD / Arrows / Gamepad / Touch · Space Jump · Shift Dash · C Camera · R Restart',
    showcaseBtn: 'Showcase',
    tryChapter2Btn: '⚡ Try Neon Hyperway',
    tryChapter2Title: 'Jump into Chapter 2 "Neon Hyperway" in Free-Play without changing unlocks',
    endlessBtn: '∞ Endless',
    endlessTitle: 'Launch Daily Seeded Challenge or custom themed Endless Highway runs',
    workshopBtn: '🛠 Workshop',
    workshopTitle: 'Build custom levels in the visual blueprint studio, share codes, and 1-click playtest in 3D',
  },
  loading: {
    eyebrow: 'INITIALIZING BABYLON + HAVOK',
    title: 'Loading Physics & Orbital Track',
    desc: 'Initializing WebGL engine and Havok Physics V2 WASM module. Use WASD / Arrows + Space, Gamepad, or Touch controls once ready.',
    showcaseFallback: 'Loading Core Asset Showcase…',
  },
  initError: {
    badge: 'Physics / Render Init Failed · No Fallback',
    title: 'Unable to Start 3D Physics Engine',
    desc: 'StarRoam requires WebGL2 and the Havok WASM physics runtime to run. Silent degradation without physics is disabled.',
    retryBtn: 'Retry Init',
    exitBtn: 'Exit Canvas',
  },
  exited: {
    eyebrow: 'SESSION DISPOSED',
    title: 'Engine Session Disposed',
    desc: 'Canvas host, render loop, physics rigid bodies, and input listeners have been cleanly released. Click below to re-enter the 3D orbital track.',
    enterBtn: 'Enter Orbital Track',
  },
  settings: {
    ariaLabel: 'Audio, Visual and Controls Settings',
    title: 'Audio, Visual & Controls',
    closeBtn: 'Close',
    skinsSubtitle: 'Energy Ball Skins (Live GLB Swap)',
    skinLockedFallback: 'Unlock via progression',
    qualitySubtitle: 'Graphics Quality Preset',
    qualityOptions: {
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
    guardrailSubtitle: 'Edge Protection Assist',
    guardrailLabel: 'Side Guardrail Assist',
    guardrailDesc:
      'Deploys holographic energy side guardrails along tracks to prevent rolling off left or right edges.',
    guardrailStatusOn: 'ON',
    guardrailStatusOff: 'OFF',
    sliderMaster: 'Master',
    sliderMusic: 'Music',
    sliderSfx: 'SFX',
    sliderVoice: 'Voice',
    touchSubtitle: 'Touch Layout & Sensitivity',
    touchLayoutRight: 'Right Jump',
    touchLayoutLeft: 'Left Jump (Mirror)',
    touchSensitivityLabel: 'Sensitivity',
    mutedOn: 'Mute All: On',
    mutedOff: 'Mute All: Off',
    voiceOn: 'Robot Voice: On',
    voiceOff: 'Robot Voice: Off',
    shakeOn: 'Screen Shake: On',
    shakeOff: 'Screen Shake: Off',
    hapticsUnsupported: 'Haptics: Unsupported',
    hapticsOn: 'Haptics: On',
    hapticsOff: 'Haptics: Off',
    hapticsTitleSupported: 'Enable or disable haptic vibration feedback',
    hapticsTitleUnsupported: 'Vibration API is not supported in this browser',
    localeBtn: 'Language: EN',
    telemetrySummary: (landings, jumps, respawns) =>
      `Telemetry: Land ${landings} · Jump ${jumps} · Respawn ${respawns}`,
    specVersion: (version) => `Spec v${version}`,
  },
  levelSelect: {
    ariaLabel: 'Star Chart Level Select',
    eyebrow: (total) => `ORBIT CAMPAIGN · ${total} STAGES`,
    title: 'Star Chart · Select Stage',
    unlockedSummary: (unlocked, total) => `Unlocked ${unlocked} / ${total}`,
    chapter1Title: 'Chapter 1 · Starlight Launch',
    chapter1Subtitle: 'Stages 1–5 · Classic Orbital Courses & Core Hazards',
    chapter2Title: 'Chapter 2 · Deep Space Frontier',
    chapter2Subtitle: 'Stages 6–8 · Extended Courses · Guardrails · Boosts & Bumpers',
    chapterSummary: (unlocked, total) => `${unlocked}/${total} Unlocked`,
    starsAria: (stars) => `Best stars ${stars} / 3`,
    parTime: (seconds) => `Par ${seconds}s`,
    coinsCount: (count) => `Coins ${count}`,
    difficulty: 'Diff',
    bestRecord: (score, formattedTime) => `Best ${score} · ${formattedTime}`,
    lockedBtn: 'Clear previous stage',
    currentBtn: 'Current · Restart',
    replayBtn: 'Replay',
    playBtn: 'Start Stage',
    freePlayOrbit06Btn: '⚡ Try Neon Hyperway',
    freePlayOrbit06Title: 'Play Chapter 2 "Neon Hyperway" directly in Free-Play without changing campaign unlocks',
    endlessBtn: '∞ Endless',
    workshopBtn: '🛠 Workshop',
  },
  growth: {
    ariaLabel: 'Orbital Progression Archive and Ball Skins',
    eyebrow: 'ORBIT PROGRESSION · ARCHIVE & WARDROBE',
    title: 'Archive · Achievements & Skins',
    achievementSummary: (unlocked, total) => `Unlocked ${unlocked} / ${total}`,
    skinSummary: (unlocked, total) => `Skins ${unlocked} / ${total}`,
    tabsAria: 'Archive categories',
    tabAchievements: (total) => `Achievements (${total})`,
    tabSkins: (total) => `Ball Skins (${total})`,
    achievementsPanelAria: 'Achievements',
    skinsPanelAria: 'Ball Skins',
    statsAria: 'Lifetime career stats',
    statCoins: 'Total Coins',
    statClears: 'Total Clears',
    statCombo: 'Max Combo',
    statPortals: 'Portal Warps',
    badgeUnlocked: 'Unlocked',
    badgeLocked: 'Locked',
    badgeEquipped: 'Equipped',
    badgeSkinUnlocked: 'Unlocked',
    badgeSkinPending: 'Locked',
    skinUnlockCondition: (requirement) => `Unlock: ${requirement}`,
    skinLockedHint: 'Complete the requirement below to equip',
    equipNow: 'Equip Now',
    footerNote: 'Stage progress, achievements, and unlocked skins are saved locally in your browser',
    resetSaveBtn: 'Reset Local Save',
    resetConfirmWarning: 'Clear all progress & achievements?',
    resetConfirmBtn: 'Confirm Reset',
    categories: {
      milestone: 'Milestone',
      collection: 'Collection',
      skill: 'Skill',
      campaign: 'Campaign',
    },
  },
  pause: {
    ariaLabel: 'Game Paused',
    eyebrow: 'PAUSED · CLOCK & COMBO FROZEN',
    title: (levelName) => `Paused · ${levelName}`,
    desc: 'Physics simulation, timer, and combo window are frozen. Press Esc / P or click below to resume.',
    statScore: 'Score',
    statElapsed: 'Elapsed',
    statCoins: 'Coins',
    statCombo: 'Combo',
    resumeBtn: 'Resume',
    restartBtn: 'Restart',
    levelSelectBtn: 'Select Stage',
    titleScreenBtn: 'Title Screen',
    exitBtn: 'Exit Canvas',
  },
  failure: {
    ariaLabel: 'Stage Attempt Interrupted',
    reasons: {
      hazard: 'Hazard Contact',
      fall: 'Fell Off Track',
    },
    infiniteRetrySuffix: ' · Infinite Retry',
    title: 'Energy Orb Off Track',
    descWithCheckpoint:
      'Checkpoint active: continue with your collected coins and score preserved; combo has reset.',
    descFresh: 'You got this! Retry immediately with zero wait, or restart the stage fresh.',
    statProgress: 'Progress',
    statScore: 'Score',
    statCoins: 'Coins',
    statDeaths: 'Deaths',
    continueCheckpointBtn: 'Continue from Checkpoint',
    retryNowBtn: 'Retry Now',
    restartLevelBtn: 'Restart Stage',
  },
  settlement: {
    ariaLabel: 'Stage Clear Settlement',
    eyebrow: 'PORTAL REACHED · LEVEL COMPLETE',
    newRecordBadge: '★ NEW RECORD!',
    title: (levelName) => `Stage Cleared · ${levelName}`,
    campaignClearNote:
      '★ Congratulations on clearing all 8 orbital stages! Replay anytime to chase 3 stars and new records.',
    starsAria: (stars) => `Earned ${stars} of 3 stars`,
    statScore: 'Final Score',
    statTime: 'Clear Time',
    statMaxCombo: 'Max Combo',
    statDeaths: 'Deaths',
    nextLevelBtn: (nextLevelName) => `Next: ${nextLevelName}`,
    playAgainBtn: 'Play Again',
    levelSelectBtn: 'Select Stage',
    starCompletedLabel: 'Goal Reached',
    starCompletedDetail: 'Warped through goal portal',
    starCollectionLabel: 'Coins ≥ 80%',
    starMasteryLabel: (parSeconds) => `0 Deaths & ≤ ${parSeconds}s`,
    starMasteryDetail: (deaths, seconds) => `${deaths} deaths · ${seconds}s`,
  },
  splitDelta: {
    ariaLabel: 'Checkpoint split delta',
    checkpointLabel: 'CHECKPOINT SPLIT',
    firstSplitBadge: 'NEW SPLIT',
    aheadLabel: 'AHEAD PB',
    behindLabel: 'BEHIND PB',
    evenLabel: 'EVEN PB',
  },
  achievementToast: {
    unlockedPrefix: 'Achievement · ',
    closeAria: 'Dismiss achievement toast',
  },
  saveNotice: {
    warningTag: 'Save Warning',
    infoTag: 'Save Sync',
    closeAria: 'Dismiss save notice',
    dismissBtn: 'Got it',
    resetNotice: 'Local save reset and default progression restored.',
  },
  compat: {
    badge: 'Compatibility Check Failed',
    title: '3D Physics Runtime Unsupported in This Browser',
    subtitle:
      'StarRoam requires both WebGL2 graphics context and WebAssembly (Havok Physics) support. Partial initialization was prevented to avoid canvas crashes.',
    statusListAria: 'Runtime capability status',
    webgl2Label: 'WebGL2: ',
    wasmLabel: 'WebAssembly: ',
    supported: 'Supported',
    unsupported: 'Unsupported',
    tipsTitle: 'Troubleshooting Tips',
    tips: [
      'Enable hardware acceleration in Browser Settings → System and restart your browser.',
      'Update to the latest Chrome / Edge / Safari and ensure GPU drivers are available.',
      'Disable browser extensions or privacy shields blocking WebGL or WebAssembly, then retry.',
    ],
    recheckBtn: 'Re-check Environment',
  },
  touch: {
    controlsAria: 'Touch controls area',
    joystickAria: 'Directional joystick',
    joystickValueText: 'Direction control',
    jumpAria: 'Jump',
    jumpLabel: 'JUMP',
    dashAria: 'Energy dash',
    dashLabel: 'DASH',
  },
  camera: {
    presets: {
      standard: 'Standard',
      wide: 'Wide',
      racer: 'Racer',
    },
    dockBtn: (presetLabel) => `Cam: ${presetLabel}`,
    dockTitle: 'Cycle camera preset (Shortcut C: Standard / Wide / Racer)',
    settingsSubtitle: 'Camera View Preset (Shortcut C)',
  },
  ability: {
    hudAria: 'Live speed and ability status',
    speedUnit: 'm/s',
    dashReady: 'DASH READY',
    dashRecharging: 'RECHARGING',
    dashKeyHint: 'Shift',
    magnetBadge: (secondsText) => `Magnet ${secondsText}s`,
    shieldBadge: 'Shield Ready',
  },
  endless: {
    ariaLabel: 'Endless Cosmic Highway Hub',
    eyebrow: 'ENDLESS COSMIC HIGHWAY · PROCEDURAL SEED',
    title: 'Endless Cosmic Highway',
    subtitle:
      'Procedural guarded highways, boost strips, and jump vaults stitched seamlessly. Compete on the daily seed or customize your own run.',
    dailyBadge: 'DAILY SEED',
    dailyTitle: 'Daily Seeded Run',
    dailyDesc:
      'Deterministic course seeded by today’s UTC date. Beat your daily best distance and high score.',
    dailySeedLabel: 'Today’s Seed',
    dailyBestDistance: 'Daily Best',
    dailyBestScore: 'Daily Score',
    startDailyBtn: '▶ Launch Daily Run',
    freeBadge: 'FREE RUN',
    freeTitle: 'Free Endless Run',
    freeDesc:
      'Pick a cosmic track theme and optional seed phrase to launch an endless guarded speedway.',
    themeLabel: 'Course Theme',
    themes: {
      orbit: 'Orbit',
      hyperway: 'Neon Hyperway',
      crystal: 'Crystal Glaciers',
      zerog: 'Zero-G Ringway',
    },
    seedLabel: 'Custom Seed (Optional)',
    seedPlaceholder: 'Leave empty for random, or enter any seed…',
    randomSeedBtn: '🎲 Random',
    allTimeBestDistance: 'All-Time Best',
    allTimeBestScore: 'Best Score',
    totalRunsLabel: 'Total Runs',
    startFreeBtn: '▶ Launch Free Run',
    footerNote: 'Distance & score records save locally · Recorded automatically on clear or exit',
  },
  workshop: {
    ariaLabel: 'StarRoam Interactive Level Workshop Studio',
    eyebrow: 'LEVEL WORKSHOP · BLUEPRINT STUDIO',
    title: 'Level Workshop',
    levelNameAria: 'Custom level name',
    levelNamePlaceholder: 'Enter custom level name…',
    templateAria: 'Switch starter template',
    templateStarterSpeedway: 'Starter Speedway',
    templatePinballPlaza: 'Pinball Plaza',
    undoBtn: 'Undo',
    redoBtn: 'Redo',
    saveBtn: 'Save Locally',
    savedToast: 'Saved to local workshop library',
    shareBtn: 'Share / JSON',
    playtestBtn: '▶ Playtest',
    statusValid: 'Valid',
    statusErrors: (count) => `${count} Errors`,
    paletteTitle: 'Palette',
    sectionPlatforms: 'Platforms',
    sectionPadsPickups: 'Pads & Pickups',
    sectionHazards: 'Hazards',
    sectionSaved: 'Saved Levels',
    toolBox: 'Track',
    toolRamp: 'Ramp',
    toolMoving: 'Moving',
    toolCollapsing: 'Collapsing',
    toolBoost: 'Boost Pad',
    toolJump: 'Jump Pad',
    toolCoin: 'Coin',
    toolMagnet: 'Magnet',
    toolShield: 'Shield',
    toolCheckpoint: 'Checkpoint',
    toolBumper: 'Bumper',
    toolSpinner: 'Spinner',
    toolLaser: 'Laser Gate',
    noSavedLevels: 'No saved custom levels yet. Click "Save Locally" above to store your blueprint.',
    loadSavedBtn: 'Load',
    deleteSavedBtn: 'Delete',
    canvasAria: '2D Top-Down Blueprint Canvas',
    canvasHint: 'Click any item to inspect; drag directly on canvas to reposition X / Z (1m snap)',
    legendSpawn: 'S Spawn',
    legendGoal: 'G Goal Portal',
    legendGuardrail: 'Cyan edge = Guardrails',
    zoomOutTitle: 'Zoom out blueprint',
    zoomInTitle: 'Zoom in blueprint',
    resetViewBtn: 'Fit',
    inspectorTitle: 'Inspector',
    noSelectionHint: 'Select any platform, pad, pickup, or hazard on the canvas to edit coordinates, size, and guardrails.',
    itemTypes: {
      spawn: 'Spawn Point',
      goal: 'Goal Portal',
      box: 'Box Platform',
      ramp: 'Ramp Platform',
      moving: 'Moving Platform',
      collapsing: 'Collapsing Tile',
      boost: 'Boost Pad',
      jump: 'Jump Pad',
      coin: 'Star Coin',
      magnet: 'Coin Magnet',
      shield: 'Energy Shield',
      checkpoint: 'Checkpoint',
      bumper: 'Pinball Bumper',
      spinner: 'Spinner Bar',
      laser: 'Laser Gate',
    },
    fieldId: 'Entity ID',
    fieldPosX: 'Pos X',
    fieldPosY: 'Pos Y',
    fieldPosZ: 'Pos Z',
    fieldWidth: 'Width W',
    fieldHeight: 'Height H',
    fieldDepth: 'Depth D',
    fieldRadius: 'Radius R',
    fieldGuardrails: 'Guardrails',
    guardrailModes: {
      none: 'None',
      both: 'Both',
      left: 'Left',
      right: 'Right',
    },
    fieldArmLength: 'Arm Length',
    fieldAngularSpeed: 'Angular Speed',
    fieldLaserWidth: 'Gate Width',
    fieldBoostSpeed: 'Boost Speed',
    fieldLaunchY: 'Launch Vel Y',
    fieldParSeconds: 'Par Time (s)',
    fieldFallY: 'Fall Y',
    fieldGravityY: 'Gravity Y',
    deleteItemBtn: 'Delete Selected',
    levelSettingsTitle: 'Level Settings',
    validationErrorsTitle: 'Live Zod Validation Issues',
    shareTitle: 'Share Code & JSON Import / Export',
    shareCodeLabel: 'Share Code (SR1:)',
    copyCodeBtn: 'Copy Code',
    copiedCodeBtn: 'Copied ✓',
    importLabel: 'Paste SR1: Share Code or Level JSON',
    importPlaceholder: 'Paste SR1:... share code or JSON payload, then click Import…',
    importBtn: 'Validate & Import',
    importSuccess: 'Imported cleanly and validated by Zod!',
    importFailedPrefix: 'Import failed: ',
  },
  levels: {
    'orbit-01': {
      name: 'Starlight Launch',
      subtitle: 'Wide Track · Basic Jumps · Slow Spinner',
    },
    'orbit-02': {
      name: 'Skyway Drift',
      subtitle: 'S-Curves · Narrow Decks · Ramps · Split Paths',
    },
    'orbit-03': {
      name: 'Vortex Gauntlet',
      subtitle: 'Staggered Spinners · Timed Lasers · Rhythm Windows',
    },
    'orbit-04': {
      name: 'Abyssal Leap',
      subtitle: 'Broken Bridges · Elevators · Moving Ferries · Chained Jumps',
    },
    'orbit-05': {
      name: 'Interstellar Warp',
      subtitle: 'Warp Portals · Combined Hazards · Risk-Reward Shortcuts',
    },
    'orbit-06': {
      name: 'Neon Hyperway',
      subtitle: 'Guardrails · Boost Pads · Jump Pads · Bumpers',
    },
    'orbit-07': {
      name: 'Crystal Glaciers',
      subtitle: 'Ice Glide · Guarded Curves · Collapsing Tiles · Vaults',
    },
    'orbit-08': {
      name: 'Zero-G Ringway',
      subtitle: 'Low Gravity · Guardrails · Pinball Arena · Grand Finale',
    },
  },
  mechanics: {
    基础跳跃: 'Basic Jump',
    斜坡: 'Ramps',
    升降台: 'Elevators',
    移动平台: 'Moving Platforms',
    旋转扫杆: 'Spinners',
    周期激光: 'Lasers',
    传送门: 'Portals',
    能量护轨: 'Guardrails',
    护轨: 'Guardrails',
    边缘护轨: 'Guardrails',
    护轨弯道: 'Guarded Curves',
    加速带: 'Boost Pads',
    弹跳垫: 'Jump Pads',
    弹跳连环: 'Vaults',
    弹射柱: 'Bumpers',
    弹射阵: 'Pinball Arena',
    碎裂踏板: 'Collapsing Tiles',
    碎裂平台: 'Collapsing Platforms',
    冰面低阻: 'Ice Glide',
    低重力: 'Low Gravity',
    低重力飞跃: 'Low Gravity',
    全机关终章: 'Grand Finale',
  },
  skins: {
    'classic-blue': { label: 'Classic Blue', requirement: 'Unlocked by default' },
    'nebula-violet': { label: 'Nebula Violet', requirement: 'Unlocked by default' },
    'energy-gold': { label: 'Energy Gold', requirement: 'Clear Stage 1 "Starlight Launch"' },
    'aurora-green': { label: 'Aurora Green', requirement: 'Earn 6 total stars' },
    'flame-red': { label: 'Flame Red', requirement: 'Reach a 5x combo in one run' },
    'ice-white': { label: 'Ice Crystal', requirement: 'Clear all 8 stages' },
  },
  achievements: {
    'first-clear': {
      title: 'First Orbit',
      description: 'Clear any orbital stage for the first time',
    },
    'coin-collector': {
      title: 'Star Coin Hunter',
      description: 'Collect 30 star coins across all runs',
    },
    'all-coins-stage': {
      title: 'Clean Sweep',
      description: 'Clear any stage with 100% coins collected',
    },
    'zero-death-clear': {
      title: 'Flawless Flight',
      description: 'Clear any stage with zero deaths',
    },
    'speed-runner': {
      title: 'Lightspeed Cruiser',
      description: 'Earn 3 stars with zero deaths under par time',
    },
    'combo-master-5': {
      title: 'Rhythm Master',
      description: 'Reach a 5x+ combo in a single run',
    },
    'combo-legend-10': {
      title: 'Unstoppable',
      description: 'Reach a 10x+ combo in a single run',
    },
    'portal-voyager': {
      title: 'Portal Voyager',
      description: 'Warp through an interstellar portal',
    },
    'star-hunter-9': {
      title: 'Star Collector',
      description: 'Earn 9 total stars across the campaign',
    },
    'campaign-conqueror': {
      title: 'Galaxy Conqueror',
      description: 'Clear all 8 orbital campaign stages',
    },
  },
};

export const UI_TRANSLATIONS: Record<Locale, UiTranslationDictionary> = {
  'zh-CN': ZH_CN,
  'en-US': EN_US,
};

export function getUiText(locale: Locale = 'zh-CN'): UiTranslationDictionary {
  return UI_TRANSLATIONS[locale] ?? ZH_CN;
}

export function getLocalizedLevelName(
  levelId: string | null | undefined,
  fallbackName: string,
  locale: Locale = 'zh-CN',
): string {
  if (!levelId) {
    return fallbackName;
  }
  const entry = getUiText(locale).levels[levelId];
  return entry ? entry.name : fallbackName;
}

export function getLocalizedLevelSubtitle(
  levelId: string | null | undefined,
  fallbackSubtitle: string,
  locale: Locale = 'zh-CN',
): string {
  if (!levelId) {
    return fallbackSubtitle;
  }
  const entry = getUiText(locale).levels[levelId];
  return entry ? entry.subtitle : fallbackSubtitle;
}

export function getLocalizedMechanicTag(tag: string, locale: Locale = 'zh-CN'): string {
  return getUiText(locale).mechanics[tag] ?? tag;
}

export function getLocalizedSkinLabel(
  skinId: string,
  fallbackLabel: string,
  locale: Locale = 'zh-CN',
): string {
  return getUiText(locale).skins[skinId]?.label ?? fallbackLabel;
}

export function getLocalizedSkinRequirement(
  skinId: string,
  fallbackRequirement: string,
  locale: Locale = 'zh-CN',
): string {
  return getUiText(locale).skins[skinId]?.requirement ?? fallbackRequirement;
}

export function getLocalizedAchievement(
  achievement: AchievementDefinition,
  locale: Locale = 'zh-CN',
): LocalizedAchievementCopy {
  const entry = getUiText(locale).achievements[achievement.id];
  return entry ?? { title: achievement.title, description: achievement.description };
}
