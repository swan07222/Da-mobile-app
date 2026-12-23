// The app's words, Chinese when the phone is in Chinese, else English. What the site says (its messages, task names, review
// notes) comes in the same language: the app sends Accept-Language.
import { getLocales } from 'expo-localization';

const zh = {
  searchTasks: '搜索镜头',
  profile: '个人资料',
  openShot: '查看镜头',
  uploadShot: '查看镜头并上传 ZIP',
  briefHelp: '查看需求、提交反馈或上传团队样片。',
  showPassword: '显示密码',
  hidePassword: '隐藏密码',
  requiredFields: '请填写所有必填项。',
  preferences: '偏好设置',
  reporting: '错误报告',
  pushLabel: '后台通知（极光推送）',
  pushServerMissing: '服务器尚未配置极光推送，请联系管理员。',
  pushPermission: '请在系统设置中允许通知。',
  pushFailed: '推送设置同步失败。请检查网络后重试。',
  screenError: '页面无法显示，请重试。',
  diagnostics: '复制诊断信息',
  copiedInfo: '诊断信息已复制',
  transfers: '待处理的传输',
  resumeZip: '继续上传',
  restartZip: '重新下载',
  checkZip: '查看提交结果',
  discardZip: '移除记录',
  discardHint: '移除本机传输记录和暂存的副本。原文件和服务器上的提交不受影响。',
  storageError: '无法保存传输，请检查可用空间后重试。',
  missingZip: '本机副本不可用，请重新选择 ZIP 文件。',
  pendingZip: '上次下载未完成，请重新下载。',
  dueSoon: '即将到期',
  setPassword: '设置密码',
  confirmPassword: '确认密码',
  mismatch: '两次输入的密码不一致',
  pushUnavailable: '此版本暂不支持推送',
  appName: 'Model3D',
  signIn: '登录',
  email: '邮箱',
  password: '密码',
  server: '平台地址',
  serverHint: '公司提供的平台地址',
  code: '验证码',
  codeHint: '验证器 App 中的 6 位数字，或一个恢复码',
  verify: '验证',
  back: '返回',
  wrong: '邮箱或密码不正确',
  network: '无法连接到平台，请检查网络',
  badServer: '此地址没有 Model3D 平台',
  chats: '消息',
  notices: '通知',
  work: '工作台',
  me: '我的',
  noChats: '还没有消息',
  noNotices: '没有通知',
  typeHere: '输入消息…',
  send: '发送',
  file: '文件',
  photo: '图片',
  translate: '翻译',
  original: '原文',
  holdVoice: '按住说话',
  voiceStarting: '正在准备录音…',
  releaseVoice: '松开发送，上滑取消',
  releaseCancel: '松开取消发送',
  voiceGranted: '麦克风已开启，请再次按住麦克风说话。',
  translating: '翻译中…',
  translateFail: '翻译暂不可用',
  recalled: '消息已撤回',
  expired: '文件已过期',
  tooBig: '文件太大',
  sending: '发送中…',
  failed: '发送失败，点按重试',
  today: '今天',
  yesterday: '昨天',
  open: '打开',
  save: '保存',
  share: '分享',
  copy: '复制',
  downloading: '下载中…',
  version: '版本',
  checkUpdate: '检查更新',
  upToDate: '已是最新版本',
  updateAvailable: '有新版本',
  autoUpdates: '自动更新',
  enableUpdates: '开启',
  autoHint: '每 4 小时检查一次。开启后可使用移动数据下载更新。请在安卓设置中允许 Model3D 安装应用。',
  autoEnabled: '每 4 小时检查一次，在后台下载并安装。安卓可能要求确认安装。',
  autoPending: '已开启自动更新。切换到后台后将尝试安装。也可立即用浏览器下载。',
  updateRequired: '需要更新后才能继续使用',
  install: '下载并安装',
  later: '以后',
  updateFailed: '更新失败',
  verifyFailed: '下载的文件校验失败，已删除',
  signOut: '退出登录',
  signOutAsk: '确定退出登录？',
  signOutIncomplete: '无法确认已清除登录凭据。请检查手机存储空间并重试。',
  cancel: '取消',
  briefs: '需求与样片',
  tasks: '任务',
  notifications: '消息通知',
  mute: '不接收手机通知',
  devices: '已登录设备',
  loading: '加载中…',
  retry: '重试',
  online: '在线',
  offline: '离线',
  reconnecting: '正在重新连接…',
  callTitle: '来电',
  callOnComputer: '手机端暂不支持通话，请在网页或电脑客户端接听。',
  // sign in by email code, join, waiting for approval
  byPassword: '密码登录',
  byCode: '邮箱验证码',
  sendCode: '发送验证码',
  codeSentTo: '验证码已发送到 {to}，15 分钟内有效。',
  emailCode: '邮件中的 6 位验证码',
  resend: '重新发送',
  resent: '已重新发送',
  join: '申请加入',
  joinTitle: '申请加入平台',
  name: '姓名',
  note: '备注（选填）',
  noteHint: '例如：哪个团队邀请了你',
  haveAccount: '已有账号？登录',
  noAccount: '还没有账号？申请加入',
  twoFactorTitle: '两步验证',
  waitingTitle: '等待管理员审核',
  waitingText: '你的加入申请已提交。管理员通过后即可使用，届时本页会自动进入。',
  checkAgain: '刷新状态',
  suspended: '此账号已停用，请联系管理员。',
  rejected: '你的申请未通过。如有疑问请联系管理员。',
  // tasks
  todo: '待做',
  fix: '待修正',
  review: '检视中',
  approved: '已通过',
  final: '客户已通过',
  noTasks: '这里没有镜头',
  claim: '领取',
  claimed: '已领取',
  mine: '我的',
  takenBy: '{name} 在做',
  free: '未领取',
  claimAsk: '领取 {code}？领取后开始计时。',
  download: '下载任务包',
  downloadAgain: '重新下载',
  downloaded: '已下载',
  openZip: '打开 / 分享',
  upload: '上传成果',
  uploadFix: '上传修正版',
  choosePack: '选择成果 ZIP',
  notZip: '请选择 ZIP 文件',
  uploading: '上传中 {pct}%',
  resuming: '从 {done} 继续上传',
  retrying: '网络中断，{s} 秒后重试…',
  received: '已收到，正在检查…',
  passed: '已通过检查，等待检视',
  refusedCheck: '未通过检查',
  uploadStopped: '上传已停止。再次选择同一文件可继续。',
  stop: '停止',
  checking: '检查中…',
  reviewNotes: '检视意见',
  reasons: '原因',
  marks: '标注画面',
  due: '截止',
  halfPayAt: '半价时间',
  releaseAt: '释放时间',
  size: '大小',
  appeal: '申诉',
  appealHint: '写明你不同意的理由',
  appealSent: '已提交申诉',
  state: '状态',
  next: '下一步',
  project: '项目',
  submitted: '已提交',
  packHint: '在电脑上用打包工具打包并检查后再上传。只检查这个 ZIP：',
  // briefs
  briefsTab: '需求',
  noBriefs: '还没有需求',
  openForFeedback: '可反馈',
  closed: '已截止',
  until: '截止 {d}',
  unread: '未读',
  docs: '文档',
  videos: '示例视频',
  results: '示例成果',
  myFeedback: '我的反馈',
  feedbackHint: '写下你的问题或建议…',
  sendFeedback: '提交反馈',
  feedbackSent: '反馈已提交',
  mySamples: '我的样片',
  uploadSample: '上传样片',
  sampleNote: '样片说明（选填）',
  sampleSent: '样片已上传',
  sampleStatus: {
    submitted: '已提交',
    received: '已收到',
    selected: '已选中',
    rejected: '未选中',
    superseded: '已替换',
  } as Record<string, string>,
  briefsReadOnly: '需求由分配台在网站上发布。你可以在这里查看、反馈和上传样片。',
  team: '团队',
  maxUpload: '最大 {n} MB',
  // notices and updates
  onWebsite: '此内容在网站上',
  openInBrowser: '在浏览器中打开',
  notes: '更新内容',
  downloadApk: '下载新版本',
  apkHint:
    '浏览器会下载安装包，下载完成后点按安装。首次安装时安卓会询问是否允许从浏览器安装。华为、荣耀手机如提示无法安装，请在“设置 > 系统和更新 > 纯净模式”中关闭纯净模式后再安装。',
  newVersion: '新版本 {v}',
  account: '账号',
  roles: '角色',
  done: '完成',
  error: '出错了',
};
type Texts = typeof zh;
const en: Texts = {
  searchTasks: 'Search shots',
  profile: 'Profile',
  openShot: 'View shot',
  uploadShot: 'View shot and upload ZIP',
  briefHelp: 'Review briefs, leave feedback or upload a team sample.',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  requiredFields: 'Complete the required fields to continue.',
  preferences: 'Preferences',
  reporting: 'Error reporting',
  pushLabel: 'Background notifications (JPush)',
  pushServerMissing: 'JPush is not configured on the server. Contact your administrator.',
  pushPermission: 'Allow notifications in your phone settings.',
  pushFailed: 'Could not sync notification settings. Check your connection and retry.',
  screenError: 'This screen could not load. Try opening it again.',
  diagnostics: 'Copy diagnostics',
  copiedInfo: 'Diagnostics copied',
  transfers: 'Pending transfers',
  resumeZip: 'Resume upload',
  restartZip: 'Restart download',
  checkZip: 'Check submission',
  discardZip: 'Remove',
  discardHint:
    'Remove this transfer and its staged copy from this phone? The original file and server submission will stay in place.',
  storageError: 'Could not save the transfer. Check available storage and try again.',
  missingZip: 'Local copy unavailable. Choose the ZIP again.',
  pendingZip: 'The previous download was interrupted. Download the ZIP again.',
  dueSoon: 'Due soon',
  setPassword: 'Set your password',
  confirmPassword: 'Confirm password',
  mismatch: 'Passwords do not match',
  pushUnavailable: 'Push unavailable in this build',
  appName: 'Model3D',
  signIn: 'Sign in',
  email: 'Email',
  password: 'Password',
  server: 'Platform address',
  serverHint: 'The address your company gave you',
  code: 'Code',
  codeHint: 'The 6 digits from your authenticator app, or a recovery code',
  verify: 'Verify',
  back: 'Back',
  wrong: 'Wrong email or password',
  network: 'Cannot reach the platform. Check your network.',
  badServer: 'No Model3D platform at this address',
  chats: 'Chats',
  notices: 'Notices',
  work: 'Work',
  me: 'Me',
  noChats: 'No messages yet',
  noNotices: 'No notices',
  typeHere: 'Message…',
  send: 'Send',
  file: 'File',
  photo: 'Photo',
  translate: 'Translate',
  original: 'Original',
  holdVoice: 'Hold to record',
  voiceStarting: 'Preparing…',
  releaseVoice: 'Release to send · Slide up to cancel',
  releaseCancel: 'Release to cancel',
  voiceGranted: 'Microphone access granted. Hold the microphone again to record.',
  translating: 'Translating…',
  translateFail: 'Translation is not available now',
  recalled: 'Message recalled',
  expired: 'File expired',
  tooBig: 'File too large',
  sending: 'Sending…',
  failed: 'Not sent. Tap to retry',
  today: 'Today',
  yesterday: 'Yesterday',
  open: 'Open',
  save: 'Save',
  share: 'Share',
  copy: 'Copy',
  downloading: 'Downloading…',
  version: 'Version',
  checkUpdate: 'Check for updates',
  upToDate: 'You have the latest version',
  updateAvailable: 'Update available',
  autoUpdates: 'Automatic updates',
  enableUpdates: 'Enable',
  autoHint:
    'Checks every 4 hours. Automatic downloads may use mobile data. Allow Model3D to install apps in Android settings.',
  autoEnabled: 'Checks every 4 hours and installs in the background. Android may ask you to confirm.',
  autoPending:
    'Automatic updates are on. Model3D will try to install in the background. You can also download now in your browser.',
  updateRequired: 'Update to keep using the app',
  install: 'Download and install',
  later: 'Later',
  updateFailed: 'Update failed',
  verifyFailed: 'The download did not check out and was deleted',
  signOut: 'Sign out',
  signOutAsk: 'Sign out?',
  signOutIncomplete: 'Could not confirm that saved credentials were removed. Check device storage and retry.',
  cancel: 'Cancel',
  briefs: 'Briefs and samples',
  tasks: 'Tasks',
  notifications: 'Notifications',
  mute: 'No phone notifications',
  devices: 'Signed-in devices',
  loading: 'Loading…',
  retry: 'Try again',
  online: 'Online',
  offline: 'Offline',
  reconnecting: 'Reconnecting…',
  callTitle: 'Incoming call',
  callOnComputer: 'Calls are not available on the phone yet. Answer on the website or the desktop app.',
  // sign in by email code, join, waiting for approval
  byPassword: 'Password',
  byCode: 'Email code',
  sendCode: 'Send code',
  codeSentTo: 'We sent a code to {to}. It works for 15 minutes.',
  emailCode: 'The 6-digit code from the email',
  resend: 'Send again',
  resent: 'Sent again',
  join: 'Join',
  joinTitle: 'Ask to join',
  name: 'Name',
  note: 'Note (optional)',
  noteHint: 'For example, which team invited you',
  haveAccount: 'Have an account? Sign in',
  noAccount: 'No account yet? Ask to join',
  twoFactorTitle: 'Two-step sign-in',
  waitingTitle: 'Waiting for approval',
  waitingText:
    'Your request to join was sent. You can start once an admin approves it; this page goes on by itself then.',
  checkAgain: 'Check again',
  suspended: 'This account is suspended. Contact an admin.',
  rejected: 'Your request was not approved. Contact an admin if you have questions.',
  // tasks
  todo: 'To do',
  fix: 'Needs fix',
  review: 'In review',
  approved: 'Approved',
  final: 'Client approved',
  noTasks: 'No shots here',
  claim: 'Take',
  claimed: 'Taken',
  mine: 'Mine',
  takenBy: '{name} has it',
  free: 'Free',
  claimAsk: 'Take {code}? The clock starts when you take it.',
  download: 'Download task',
  downloadAgain: 'Download again',
  downloaded: 'Downloaded',
  openZip: 'Open / share',
  upload: 'Upload result',
  uploadFix: 'Upload the fix',
  choosePack: 'Choose the result ZIP',
  notZip: 'Choose a ZIP file',
  uploading: 'Uploading {pct}%',
  resuming: 'Carrying on from {done}',
  retrying: 'Connection lost. Trying again in {s} s…',
  received: 'Received, checking…',
  passed: 'Passed the checks, waiting for review',
  refusedCheck: 'Did not pass the checks',
  uploadStopped: 'Upload stopped. Choose the same file again to carry on.',
  stop: 'Stop',
  checking: 'Checking…',
  reviewNotes: 'Review notes',
  reasons: 'Reasons',
  marks: 'Marked frames',
  due: 'Due',
  halfPayAt: 'Half pay from',
  releaseAt: 'Released at',
  size: 'Size',
  appeal: 'Appeal',
  appealHint: 'Write why you disagree',
  appealSent: 'Appeal sent',
  state: 'State',
  next: 'Next',
  project: 'Project',
  submitted: 'Submitted',
  packHint: 'Pack and check it on the computer with the packing kit first. Only this ZIP is checked:',
  // briefs
  briefsTab: 'Briefs',
  noBriefs: 'No briefs yet',
  openForFeedback: 'Open',
  closed: 'Closed',
  until: 'Until {d}',
  unread: 'New',
  docs: 'Documents',
  videos: 'Example videos',
  results: 'Example results',
  myFeedback: 'My feedback',
  feedbackHint: 'Your questions or suggestions…',
  sendFeedback: 'Send feedback',
  feedbackSent: 'Feedback sent',
  mySamples: 'My samples',
  uploadSample: 'Upload a sample',
  sampleNote: 'About the sample (optional)',
  sampleSent: 'Sample uploaded',
  sampleStatus: {
    submitted: 'Submitted',
    received: 'Received',
    selected: 'Selected',
    rejected: 'Not selected',
    superseded: 'Replaced',
  } as Record<string, string>,
  briefsReadOnly:
    'Dispatch publishes briefs on the website. Here you can read them, leave feedback and upload samples.',
  team: 'Team',
  maxUpload: 'Up to {n} MB',
  // notices and updates
  onWebsite: 'This is on the website',
  openInBrowser: 'Open in browser',
  notes: 'What is new',
  downloadApk: 'Download the new version',
  apkHint:
    'The browser downloads the installer; tap it when it is done. The first time, Android asks to allow installs from the browser. On a Huawei or Honor phone that refuses it, turn off Pure mode (Settings > System & updates > Pure mode) and install again.',
  newVersion: 'Version {v}',
  account: 'Account',
  roles: 'Roles',
  done: 'Done',
  error: 'Something went wrong',
};

export const lang: 'zh' | 'en' = /^zh/i.test(getLocales()[0]?.languageCode || '') ? 'zh' : 'en';
export const t: Texts = lang === 'zh' ? zh : en;

/** "{name} has it" with the values filled in */
export const fill = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

// ---- the website's own words (src/site-words.ts, copied from the site's locale files by scripts/site-words.mjs)
import { siteEn, siteZh } from './site-words';

const site = lang === 'zh' ? siteZh : siteEn;

/** Index of the brace that closes the one at `open` */
function closing(s: string, open: number) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return i;
  }
  return -1;
}
function options(body: string) {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const name = body.slice(i, open).trim();
    const end = closing(body, open);
    if (end < 0) break;
    out[name] = body.slice(open + 1, end);
    i = end + 1;
  }
  return out;
}
/** The site's message format (website core/i18n.ts): {name}, {n, plural, one {..} other {..}} (# = n), {x, select, ..} */
function format(s: string, vars: Record<string, unknown>): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('{', i);
    if (open < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, open);
    const end = closing(s, open);
    if (end < 0) {
      out += s.slice(open);
      break;
    }
    const inner = s.slice(open + 1, end);
    const m = /^\s*(\w+)\s*(?:,\s*(plural|select)\s*,([\s\S]*))?$/.exec(inner);
    if (!m || !(m[1] in vars)) out += `{${inner}}`;
    else if (!m[2]) out += String(vars[m[1]] ?? '');
    else {
      const v = vars[m[1]];
      const opts = options(m[3]);
      let picked: string;
      if (m[2] === 'plural') {
        const n = Number(v);
        picked = (opts[`=${n}`] ?? (n === 1 ? opts.one : undefined) ?? opts.other ?? '').replace(/#/g, String(n));
      } else picked = opts[String(v)] ?? opts.other ?? '';
      out += format(picked, vars);
    }
    i = end + 1;
  }
  return out;
}

/** The website's text for a key ("ui.Bell.markAllRead"), in the app's language; the key itself when the site has none */
export function w(key: string, vars?: Record<string, unknown>): string {
  const raw = site[key];
  if (raw === undefined) return key;
  return vars || raw.includes('{') ? format(raw, vars || {}) : raw;
}
/** The site's text with its <b>…</b> marks taken out (the app shows those words plainly) */
export const wPlain = (key: string, vars?: Record<string, unknown>) =>
  w(key, vars)
    .replace(/<\/?(b|span|strong)>/g, '')
    .replace(/<br>/g, '\n')
    .replace(/&amp;/g, '&');
