import type { EvidenceCard, SuspectProfile, TruthNode } from './types';

export const CASE_META = {
  caseNumber: 'CASE-AF-0419',
  title: '午夜观测站失窃案 · 23:40 的停电',
  subtitle: '云栖天文与 AI 联合实验室 · 7 层生物锁气密室',
  maxTurns: 15,
  targetAsset: '「星曜-IV」光子神经网络原型芯片',
  brief:
    '昨晚 23:40–23:52，7 楼核心实验室突发 12 分钟局部断电，生物锁回退至应急维护通道。复电后，保险柜内的「星曜-IV」原型芯片不翼而飞。案发时段楼内仅有 3 人。你只有 15 轮审讯行动点——稳住信任、寻找供词矛盾、甩出证物与跨席证词击穿防线，但切忌无脑施压逼出“律师熔断”。',
};

/**
 * Authoritative Ground-Truth Graph.
 * Each suspect Agent ONLY receives nodes where `knownBy.includes(suspectId)`.
 * Nodes in `hiddenFrom` are physically excluded from that suspect's prompt/context.
 */
export const TRUTH_GRAPH: TruthNode[] = [
  {
    id: 'T1',
    time: '23:32',
    location: '7F 配电间',
    fact: '陈默拧松了备用 UPS 切换阀制造局部断电，意图清洗自己私下出租实验室 GPU 算力的运行日志，并将备份日志 U 盘藏进茶水间微波炉顶部。',
    knownBy: ['chen_mo'],
    hiddenFrom: ['lin_zhiwei', 'zhou_quan'],
    category: 'coverup',
  },
  {
    id: 'T2',
    time: '23:35',
    location: '7F 东侧走廊',
    fact: '老周巡楼时亲眼看见陈默满手灰尘、神色慌张地从 7F 配电间走出来，手里攥着一把内六角扳手。',
    knownBy: ['zhou_quan', 'chen_mo'],
    hiddenFrom: ['lin_zhiwei'],
    category: 'timeline',
  },
  {
    id: 'T3',
    time: '23:39',
    location: '7F 拐角茶水间外',
    fact: '陈默藏完 U 盘走出茶水间时，看见林知微怀里紧抱着一个银色宽口恒温保温杯，快步朝 702 气密室方向走去。',
    knownBy: ['chen_mo', 'lin_zhiwei'],
    hiddenFrom: ['zhou_quan'],
    category: 'timeline',
  },
  {
    id: 'T4',
    time: '23:40',
    location: '702 气密室门禁',
    fact: '7F 断电瞬间，702 生物锁自动降级为应急 4 位维护码模式。林知微输入了陈默上周忘在白板角落的临时维护码 0419 进入气密室。',
    knownBy: ['lin_zhiwei'],
    hiddenFrom: ['chen_mo', 'zhou_quan'],
    category: 'physical',
  },
  {
    id: 'T5',
    time: '23:43',
    location: '702 室内与门外走廊',
    fact: '林知微取出「星曜-IV」原型芯片，旋开银色保温杯底部的双层防磁夹层藏入芯片；摸黑出门时撞翻走廊小桌上的陶瓷马克杯，右手虎口被碎瓷划伤，鞋底沾上冷美式咖啡渍。',
    knownBy: ['lin_zhiwei'],
    hiddenFrom: ['chen_mo', 'zhou_quan'],
    category: 'physical',
  },
  {
    id: 'T6',
    time: '23:46',
    location: '702 门外走廊',
    fact: '老周听到碎裂声赶到 702 门外，撞见捂着右手的林知微，并在碎瓷片旁捡到林知微扯断的半截蓝色实习生工牌挂绳。',
    knownBy: ['zhou_quan', 'lin_zhiwei'],
    hiddenFrom: ['chen_mo'],
    category: 'physical',
  },
  {
    id: 'T7',
    time: '23:49',
    location: '7F 监控值班室',
    fact: '林知微谎称自己只是违规带走了测试板怕被导师开除，当场向老周的私人账号转账 3 万元，请求老周把 23:40–23:45 的 7F 走廊本地监控覆盖掉。',
    knownBy: ['zhou_quan', 'lin_zhiwei'],
    hiddenFrom: ['chen_mo'],
    category: 'coverup',
  },
  {
    id: 'T8',
    time: '次日 00:10',
    location: '审讯前现场封控',
    fact: '芯片此刻仍在林知微随身携带的银色宽口保温杯底部夹层中；陈默与芯片失窃本身无关，但因怕挖矿日志曝光而撒谎称自己全程在工位写驱动。',
    knownBy: ['lin_zhiwei'],
    hiddenFrom: ['chen_mo', 'zhou_quan'],
    category: 'motive',
  },
];

export const EVIDENCE_CATALOG: EvidenceCard[] = [
  {
    id: 'ev_power_log',
    code: 'EV-01',
    title: '7F 配电断电记录（23:40–23:52）',
    summary: '配电柜主闸未跳闸，系备用 UPS 切换阀被人工拧松导致 12 分钟局部断电。',
    detail: '电力运维初检报告：配电间 UPS 旁路阀螺丝有新鲜六角扳手划痕，操作时间推算为 23:30–23:36。',
    unlockedByDefault: true,
    sourceHint: '初始卷宗',
    tag: 'digital',
  },
  {
    id: 'ev_broken_mug',
    code: 'EV-02',
    title: '702 走廊碎瓷片与咖啡渍',
    summary: '702 门外地面散落白色陶瓷碎片、未干冷美式咖啡渍，以及一滴极微量的指缘血迹。',
    detail: '法医勘查：碎瓷边缘残留微量 O 型血，说明案发黑暗中有人在 702 门口撞翻杯子并划伤手部。',
    unlockedByDefault: true,
    sourceHint: '初始卷宗',
    tag: 'forensic',
  },
  {
    id: 'ev_code_0419',
    code: 'EV-03',
    title: '应急维护码「0419」开门日志',
    summary: '23:41:08，702 气密门在断电降级模式下被应急码 0419 打开，该码仅陈默曾在白板写过。',
    detail: '生物锁固件审计：维护码 0419 系上周调试时由陈默创建，原定次日删除，却意外保留在白板右下角。',
    unlockedByDefault: true,
    sourceHint: '初始卷宗',
    tag: 'digital',
  },
  {
    id: 'ev_usb_mining',
    code: 'EV-04',
    title: '微波炉顶的 GPU 日志 U 盘',
    summary: '在茶水间微波炉顶起获的加密 U 盘，内含陈默私租实验室 A100 集群的计费脚本，无芯片数据。',
    detail: '证明陈默制造断电是为了销毁私租算力日志；同时 U 盘时间戳显示 23:38–23:44 他一直在茶水间重启脚本，没有进入 702。',
    unlockedByDefault: false,
    sourceHint: '击穿陈默配电间防线解锁',
    tag: 'digital',
  },
  {
    id: 'ev_blue_lanyard',
    code: 'EV-05',
    title: '半截蓝色实习生工牌挂绳',
    summary: '老周交出的断裂蓝色尼龙挂绳，卡扣内侧刻有实习生编号「INT-09（林知微）」。',
    detail: '挂绳断口沾有与 702 走廊完全一致的冷美式咖啡渍，直接打穿林知微“整晚在 5 楼宿舍没上过 7 楼”的伪证。',
    unlockedByDefault: false,
    sourceHint: '击穿老周巡楼防线解锁',
    tag: 'physical',
  },
  {
    id: 'ev_transfer_30k',
    code: 'EV-06',
    title: '23:49 凌晨 3 万元私人转账记录',
    summary: '林知微向老周个人尾号 8812 账户转账 ¥30,000，备注仅写「加急器材赔付」。',
    detail: '结合监控服务器 23:40–23:45 区间被手动覆盖的记录，形成完整的收买灭证链条。',
    unlockedByDefault: false,
    sourceHint: '追问监控缺失并施压老周解锁',
    tag: 'financial',
  },
  {
    id: 'ev_thermos_xray',
    code: 'EV-07',
    title: '银色保温杯底部 X 光扫查令',
    summary: '陈默证词指向林知微案发前紧抱银色保温杯；应急安检扫查发现杯底夹层藏有高密度金属晶圆封装体！',
    detail: '决定性铁证：夹层内封装尺寸与「星曜-IV」光子原型芯片 100% 吻合，且林知微右手虎口确有新鲜瓷片划伤。',
    unlockedByDefault: false,
    sourceHint: '用陈默目击供词交叉对质林知微解锁',
    tag: 'forensic',
  },
];

export const SUSPECTS: SuspectProfile[] = [
  {
    id: 'chen_mo',
    name: '陈默',
    englishName: 'CHEN MO',
    role: '首席硬件工程师',
    age: 34,
    avatarAccent: '#38bdf8',
    badgeCode: 'SUSP-01',
    publicAlibi: '声称 23:20 至 00:00 一直坐在 705 工位调驱动，停电时在原地等复电，从未去过配电间或 702。',
    demeanor: '理性克制、言语带轻微技术傲慢；对“偷芯片”有底气，但一提配电间扳手或茶水间会瞬间紧张。',
    initialMetrics: { calm: 82, trust: 45, stress: 22, bpm: 72 },
    lawyerThreshold: { minStress: 94, maxTrust: 20 },
    fractureThreshold: 68,
    openingLine:
      '警探，我知道 0419 是我上周设的临时维护码，所以你第一个找我。但我直说：23:20 以后我寸步没离开 705 工位，芯片失窃跟我毫无关系。',
    quickQuestions: [
      {
        id: 'cm_q1',
        label: '核对 23:30–23:45 行踪',
        prompt: '你说你寸步没离开 705 工位，23:35 左右你有没有去过 7 楼配电间或茶水间？',
        recommendedStance: 'pressure',
      },
      {
        id: 'cm_q2',
        label: '追问 0419 维护码泄露',
        prompt: '既然维护码 0419 是你设的，除了你还有谁能看到这个密码？停电前后你看见走廊有谁经过？',
        recommendedStance: 'empathy',
      },
      {
        id: 'cm_q3',
        label: '施压算力与停电动机',
        prompt: '别拿调试当借口了。UPS 阀门是专业人士用内六角拧松的，你制造停电到底想掩盖什么？',
        recommendedStance: 'ambush',
      },
    ],
    secretBriefForLLM:
      '你没有偷星曜-IV芯片。你在23:32去配电间用内六角扳手拧松UPS阀制造停电，是为了掩盖你私租实验室GPU集群的日志，并把日志U盘藏在茶水间微波炉顶。23:39你从茶水间出来时，确实看到林知微抱着银色宽口保温杯快步走向702气密室。只要对方没有拿出老周的目击供词或配电间铁证，你死咬自己没去过配电间；一旦被击穿，你宁可坦白私租GPU也不背偷芯片的黑锅，并供出23:39看见林知微抱保温杯去702。',
    isolatedKnowledgeIds: ['T1', 'T2', 'T3'],
  },
  {
    id: 'lin_zhiwei',
    name: '林知微',
    englishName: 'LIN ZHIWEI',
    role: 'AI 硬件组实习研究员',
    age: 22,
    avatarAccent: '#f43f5e',
    badgeCode: 'SUSP-02',
    publicAlibi: '声称 23:15 就回 5 楼临时休息间整理论文，停电时在刷手机，整个 23:30 后都没上过 7 楼。',
    demeanor: '表面礼貌乖巧、语速平稳，但始终下意识把右手藏在袖口里，对“保温杯”“702门口”“创可贴”高度戒备。',
    initialMetrics: { calm: 76, trust: 58, stress: 26, bpm: 78 },
    lawyerThreshold: { minStress: 95, maxTrust: 18 },
    fractureThreshold: 74,
    openingLine:
      '警探您好，听说星曜-IV 丢了我也吓了一跳……不过我 23:15 就下楼回 5 楼休息间改实验报告了，停电的时候我根本不在 7 楼。',
    quickQuestions: [
      {
        id: 'lz_q1',
        label: '观察右手与碎瓷血迹',
        prompt: '你一直把右手缩在袖子里做什么？702 门口的碎陶瓷杯上有微量新鲜血迹，伸出右手给我看看。',
        recommendedStance: 'pressure',
      },
      {
        id: 'lz_q2',
        label: '温和询问 5 楼不在场证明',
        prompt: '别紧张，只是例行核对。23:35 到 23:50 你在 5 楼有刷门禁或者和谁说过话吗？你的银色保温杯一直带在身边？',
        recommendedStance: 'empathy',
      },
      {
        id: 'lz_q3',
        label: '质问 0419 密码与老周',
        prompt: '你不仅上过 7 楼，还知道白板上的维护码 0419，甚至在 23:49 给安保老周转过钱，对不对？',
        recommendedStance: 'ambush',
      },
    ],
    secretBriefForLLM:
      '你就是偷走星曜-IV芯片的真凶！你23:39抱着银色宽口保温杯上7楼，趁23:40停电用白板角落看到的维护码0419打开702，把芯片藏进保温杯底部防磁夹层。23:43摸黑出门时撞翻走廊马克杯划伤右手虎口（现贴创可贴），扯断了蓝色实习生工牌挂绳。23:46被老周撞见后，你谎称只是私带测试板，23:49给老周转了3万元让他覆盖23:40-23:45监控。在没有硬物证或交叉供词拍脸前，你坚持自己在5楼休息、手是被纸划伤；一旦被保温杯目击证词/蓝色挂绳/3万转账连环击穿，你的心理防线崩塌。',
    isolatedKnowledgeIds: ['T3', 'T4', 'T5', 'T6', 'T7', 'T8'],
  },
  {
    id: 'zhou_quan',
    name: '老周',
    englishName: 'ZHOU QUAN',
    role: '夜班安保主管',
    age: 48,
    avatarAccent: '#f59e0b',
    badgeCode: 'SUSP-03',
    publicAlibi: '声称 23:35 巡完 7 楼就回 1 楼值班室，停电导致 7 楼监控自动重启丢了 5 分钟录像，没见过任何人。',
    demeanor: '老实敦厚但眼神闪烁、频繁搓手；怕丢工作也怕牵连重罪，一旦得知丢的是国家实验室核心芯片而不是“普通测试板”，最容易被策反突破。',
    initialMetrics: { calm: 68, trust: 52, stress: 30, bpm: 76 },
    lawyerThreshold: { minStress: 94, maxTrust: 16 },
    fractureThreshold: 64,
    openingLine:
      '警官，我在大楼干了十二年保安了。昨晚 23:35 巡完 7 楼啥异常没有，后面一停电老旧录像机自己重启，23:40 到 23:45 那段确实没录上啊。',
    quickQuestions: [
      {
        id: 'zq_q1',
        label: '核查 23:35 巡楼目击',
        prompt: '23:35 你在 7 楼巡楼的时候，配电间那边真没碰见任何人？比如陈默工程师？',
        recommendedStance: 'empathy',
      },
      {
        id: 'zq_q2',
        label: '戳穿 5 分钟监控覆盖',
        prompt: '停电是 23:40 到 23:52，为什么录像只精准缺了 23:40 到 23:45 这五分钟？有人让你手动删的吧？',
        recommendedStance: 'pressure',
      },
      {
        id: 'zq_q3',
        label: '告知案情严重性施压',
        prompt: '老周，丢的不是普通测试板，是价值上千万的「星曜-IV」核心芯片！替真凶删监控是要坐牢的，23:46 你在 702 门口到底捡到了什么？',
        recommendedStance: 'ambush',
      },
    ],
    secretBriefForLLM:
      '你不是偷芯片的主谋。23:35巡楼时你亲眼看到陈默满手灰拿着内六角扳手从7F配电间出来。23:46听到碎瓷声赶到702门口，撞见捂着右手的林知微并捡到她扯断的半截蓝色工牌挂绳；林知微哭着说自己违规带测试板怕被开除，23:49给你转了3万元求你覆盖23:40-23:45的走廊监控。你以为只是小事才收钱帮忙。如果对方用共情或点出芯片失窃的刑事后果/监控精准缺失5分钟，你会极度动摇并交出蓝色挂绳、坦白3万转账和看见陈默出配电间。',
    isolatedKnowledgeIds: ['T2', 'T6', 'T7'],
  },
];

export const SUSPECT_MAP: Record<SuspectProfile['id'], SuspectProfile> = {
  chen_mo: SUSPECTS[0],
  lin_zhiwei: SUSPECTS[1],
  zhou_quan: SUSPECTS[2],
};

export const EVIDENCE_MAP: Record<string, EvidenceCard> = Object.fromEntries(
  EVIDENCE_CATALOG.map((item) => [item.id, item]),
);
