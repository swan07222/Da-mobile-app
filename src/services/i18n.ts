// The app's words in the language chosen under Me, else the phone's: Chinese when it is in Chinese, else English. What the site says (its messages, task names, review
// notes) comes in the same language: the app sends the site's language cookie.
import { getLocales } from 'expo-localization';
import storage from 'expo-sqlite/kv-store';
import { siteEn, siteZh } from './site-words';

const zh = {
  searchTasks: '搜索镜头',
  briefHelp: '查看需求、提交反馈或上传团队样片。',
  showPassword: '显示密码',
  hidePassword: '隐藏密码',
  requiredFields: '请填写所有必填项。',
  preferences: '偏好设置',
  reporting: '错误报告',
  pushPermission: '请在系统设置中允许通知。',
  screenError: '页面无法显示，请重试。',
  diagnostics: '复制诊断信息',
  copiedInfo: '诊断信息已复制',
  transfers: '待处理的传输',
  resumeZip: '继续上传',
  restartZip: '继续下载',
  checkZip: '查看提交结果',
  discardZip: '移除记录',
  discardHint: '移除本机传输记录和暂存的副本。原文件和服务器上的提交不受影响。',
  storageError: '无法保存传输，请检查可用空间后重试。',
  missingZip: '本机副本不可用，请重新选择 ZIP 文件。',
  zipRefused: '这个 ZIP 没有通过检查。请按列出的问题修改，再重新选择。',
  pendingZip: '下载未完成。再次点下载即可继续；若文件已更新，将重新下载。',
  downloadRetry: '连接中断，{s} 秒后自动重试。',
  dueSoon: '即将到期',
  setPassword: '设置密码',
  confirmPassword: '确认密码',
  mismatch: '两次输入的密码不一致',
  appName: 'Model3D',
  loading: '正在加载…',
  signIn: '登录',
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
  draft: '草稿',
  notSent: '未发送',
  notices: '通知',
  me: '我的',
  file: '文件',
  photo: '图片',
  camera: '拍照',
  cameraOff: '没有相机权限。请在系统设置中允许 Model3D 使用相机。',
  openSettings: '打开设置',
  photosMax: '一次最多发送 {n} 个',
  removeAttachment: '移除 {name}',
  fileGone: '这个文件已不存在，或你不能再查看',
  fileFailed: '文件没有下载成功，请重试',
  chosen: '{n, plural, other {已选 # 个}}',
  translate: '翻译',
  holdVoice: '按住说话',
  sendVoice: '发送语音消息',
  voiceStarting: '正在准备录音…',
  releaseVoice: '松开发送，上滑取消',
  releaseCancel: '松开取消发送',
  leftGroup: '你已不在群聊“{title}”中。',
  voiceGranted: '麦克风已开启，请再次按住麦克风说话。',
  translating: '翻译中…',
  translateFail: '翻译暂不可用',
  open: '打开',
  copy: '复制',
  downloading: '下载中…',
  version: '版本',
  checkUpdate: '检查更新',
  upToDate: '已是最新版本',
  updateAvailable: '有新版本',
  autoUpdates: '自动更新',
  enableUpdates: '开启',
  autoHint: '每 4 小时检查一次，仅在 Wi-Fi 等不计流量的网络下下载更新。请在安卓设置中允许 Model3D 安装应用。',
  autoEnabled: '每 4 小时检查一次，连接 Wi-Fi 时在后台下载并安装。安卓可能要求确认安装。',
  autoPending: '已开启自动更新，连接 Wi-Fi 后会自动下载。也可立即用浏览器下载。',
  updateReady: '更新已下载，可以安装。安装时应用会关闭。',
  installNow: '立即安装',
  installBusy: '正在传输文件，请在传输结束后安装。',
  updateRequired: '需要更新后才能继续使用',
  later: '以后',
  updateFailed: '更新失败',
  signOut: '退出登录',
  signOutAsk: '确定退出登录？',
  signOutLoses: '以下内容只保存在这部手机上，退出后将被删除：',
  lostUploads: '{n} 个未完成的 ZIP 上传',
  lostMessages: '{n} 条未发送的消息',
  lostDrafts: '{n} 条草稿',
  signOutIncomplete: '无法确认已清除登录凭据。请检查手机存储空间并重试。',
  cancel: '取消',
  tasks: '任务',
  notifications: '消息通知',
  retry: '重试',
  reconnecting: '正在重新连接…',
  callTitle: '来电',
  callOnComputer: '手机端暂不支持通话，请在网页或电脑客户端接听。',
  byPassword: '密码登录',
  byCode: '邮箱验证码',
  sendCode: '发送验证码',
  resent: '已重新发送',
  name: '姓名',
  haveAccount: '已有账号？登录',
  twoFactorTitle: '两步验证',
  waitingText: '你的加入申请已提交。管理员通过后即可使用，届时本页会自动进入。',
  checkAgain: '刷新状态',
  notYet: '状态没有变化（{time} 检查）。',
  suspended: '此账号已停用，请联系管理员。',
  rejected: '你的申请未通过。如有疑问请联系管理员。',
  openZip: '打开 / 分享',
  stop: '停止',
  submitted: '已提交',
  briefsTab: '需求',
  downloadApk: '下载新版本',
  apkHint:
    '浏览器会下载安装包，下载完成后点按安装。首次安装时安卓会询问是否允许从浏览器安装。华为、荣耀手机如提示无法安装，请在“设置 > 系统和更新 > 纯净模式”中关闭纯净模式后再安装。',
  newVersion: '新版本 {v}',
  account: '账号',
  error: '出错了',
  imageFailed: '图片无法加载',
  shotHidden: '你无法查看此镜头，或它已被删除。',
  clientTab: '项目',
  guide: '项目指南',
  readGuide: '阅读项目指南',
  saveFile: '保存到“下载”',
  savedFile: '已保存到手机的“下载 / Model3D”',
  shareFile: '分享…',
  videoFailed: '视频无法播放',
  savedCopy: '没有网络，显示的是手机上次保存的内容。',
  fileReady: '已下载，点按打开',
  sending: '正在上传',
  takeOnly: '只领取，稍后下载',
  downloadAgain: '重新下载',
  zipSpace: '任务 ZIP 占用空间',
  zipSpaceFree: '删除',
  zipSpaceAsk: '删除已下载到手机的任务 ZIP？网站上的文件还在，需要时可以重新下载。',
  take: '领取',
  takeAsk: '领取这个镜头？领取后由你负责，时限开始计算；以前领过的，时限接着原来的算。你可以稍后在手机或电脑上下载。',
  connecting: '正在连接…',
  forwarded: '已转发。',
  deleteAsk: '删除这条消息？聊天中的所有人都将看不到它，且无法恢复。',
  newMessages: '新消息',
  toNewest: '回到最新消息',
  nothingUnread: '没有未读的会话。',
  handInFailed: '提交没有成功。已上传的部分会保留，再次点“提交”即可继续。',
  previous: '上一页',
  next: '下一页',
  manageOnSite: '在网页中管理',
  fullGuide: '查看完整作业指南（含图片）',
  uploadUnfinished: '上传未完成，打开镜头即可继续',
  zipUnfinished: '下载未完成，打开镜头即可继续',
  checkWaits: '已上传，打开镜头查看检查结果',
  changeHere: '这里需要修改',
  payDetails: '在网页中查看全部明细',
  privacy: '隐私说明',
  agree: '同意并继续',
  disagree: '不同意',
  disagreed: '没有你的同意，应用无法使用。你仍可以使用网站。',
  sendReports: '应用出错时，向平台发送错误报告',
  jpushPolicy: '极光隐私政策',
  pushAsk: '应用关闭时，也想收到新消息、任务结果和到期提醒吗？',
  pushAskClient: '应用关闭时，也想收到新消息和交付提醒吗？',
  pushAskHow: '通知由极光推送发送，只显示谁发来消息，或哪个任务、项目有变化。可随时在“我的”中关闭。',
  messageSomeone: '点 ＋ 给其他人发消息。',
  turnOn: '打开通知',
  notNow: '以后再说',
  morePages: '网站上的其他页面',
  staySignedIn: '在这部手机上最长保持登录 30 天。',
  pushServerMissing: '平台尚未开通手机通知，请联系管理员。',
  pushFailed: '通知设置没有保存成功。请检查网络后重试。',
  pushUnavailable: '此版本不支持手机通知',
  serverError: '平台暂时出了问题，请稍后再试。',
  zipNotNeeded: '这个镜头的下载不能继续：它的状态已变，或已不由你负责。如仍需要，请打开镜头重新领取。',
  halfRetaken: '你再次领取时，全额报酬时限已过',
  micOff: '没有麦克风权限，没有录音。请在系统设置中允许 Model3D 使用麦克风。',
  micDenied: '没有麦克风权限，没有录音。请再次按住麦克风，并选择允许。',
  clearOrAll: '清除搜索，或选“全部”。',
  sameZip: '这个文件和下载到手机的任务 ZIP 大小相同，可能就是原文件。请确认选的是做好的 ZIP。',
  otherProject: '下一个任务在其他项目里，现在打开吗？',
  markedFrames: '问题截图（{n} 张）：点图片查看大图',
  checksum: '校验文件（.sha256）',
  otherGroup: '去“{name}”看看（{n}）',
  otherFree: '看看“{name}”有没有可领取的任务',
  signedOut: '你已被退出登录：登录已过期、密码已更改，或账号已停用。请重新登录。',
  deliveries: '交付',
  people: '联系人',
  chatsOrPeople: '搜索会话或联系人',
  language: '语言',
  phoneLanguage: '跟随手机',
  languageLater: '文件传输结束后，应用会换成所选语言。',
  offlineWork: '离线作业',
  offlineLead: '在这里查看镜头。领取、下载和提交做好的 ZIP 在离线作业页进行。',
  offlineOpen: '领取、下载或提交',
  offlineNone: '现在没有要做或要修改的镜头。',
  offlineAll: '查看全部 {n} 个镜头',
  offlineFree: '未领取',
};
type Texts = typeof zh;
const en: Texts = {
  searchTasks: 'Search shots',
  briefHelp: 'Review briefs, leave feedback or upload a team sample.',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  requiredFields: 'Complete the required fields to continue.',
  preferences: 'Preferences',
  reporting: 'Error reporting',
  pushPermission: 'Allow notifications in your phone settings.',
  screenError: 'This screen could not load. Try opening it again.',
  diagnostics: 'Copy diagnostics',
  copiedInfo: 'Diagnostics copied',
  transfers: 'Pending transfers',
  resumeZip: 'Resume upload',
  restartZip: 'Continue download',
  checkZip: 'Check submission',
  discardZip: 'Remove',
  discardHint:
    'Remove this transfer and its staged copy from this phone? The original file and server submission will stay in place.',
  storageError: 'Could not save the transfer. Check available storage and try again.',
  missingZip: 'Local copy unavailable. Choose the ZIP again.',
  zipRefused: 'This ZIP was not accepted. Fix what is listed, then choose it again.',
  pendingZip: 'The download did not finish. Press download again to go on; a file that has changed starts again.',
  downloadRetry: 'Connection lost. Trying again in {s} s.',
  dueSoon: 'Due soon',
  setPassword: 'Set your password',
  confirmPassword: 'Confirm password',
  mismatch: 'Passwords do not match',
  appName: 'Model3D',
  loading: 'Loading…',
  signIn: 'Sign in',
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
  draft: 'Draft',
  notSent: 'Not sent',
  notices: 'Notices',
  me: 'Me',
  file: 'File',
  photo: 'Photos',
  camera: 'Take a photo',
  cameraOff: 'Model3D may not use the camera. Allow it in the phone settings.',
  openSettings: 'Open settings',
  photosMax: 'You can send up to {n} at a time',
  removeAttachment: 'Remove {name}',
  fileGone: 'This file no longer exists, or you can no longer see it',
  fileFailed: 'The file could not be downloaded. Try again.',
  chosen: '{n, plural, one {# selected} other {# selected}}',
  translate: 'Translate',
  holdVoice: 'Hold to record',
  sendVoice: 'Send voice message',
  voiceStarting: 'Preparing…',
  releaseVoice: 'Release to send · Slide up to cancel',
  releaseCancel: 'Release to cancel',
  leftGroup: 'You are no longer in the group “{title}”.',
  voiceGranted: 'Microphone access granted. Hold the microphone again to record.',
  translating: 'Translating…',
  translateFail: 'Translation is not available now',
  open: 'Open',
  copy: 'Copy',
  downloading: 'Downloading…',
  version: 'Version',
  checkUpdate: 'Check for updates',
  upToDate: 'You have the latest version',
  updateAvailable: 'Update available',
  autoUpdates: 'Automatic updates',
  enableUpdates: 'Enable',
  autoHint:
    'Checks every 4 hours and downloads only on Wi-Fi or another unmetered network. Allow Model3D to install apps in Android settings.',
  autoEnabled:
    'Checks every 4 hours, then downloads on Wi-Fi and installs in the background. Android may ask you to confirm.',
  autoPending: 'Automatic updates are on: this one downloads on Wi-Fi. You can also download it now in your browser.',
  updateReady: 'The update is downloaded and ready to install. The app closes while it installs.',
  installNow: 'Install now',
  installBusy: 'A file is being transferred. Install the update when it is done.',
  updateRequired: 'Update to keep using the app',
  later: 'Later',
  updateFailed: 'Update failed',
  signOut: 'Sign out',
  signOutAsk: 'Sign out?',
  signOutLoses: 'These are only on this phone and will be deleted:',
  lostUploads: '{n, plural, one {# unfinished upload} other {# unfinished uploads}}',
  lostMessages: '{n, plural, one {# unsent message} other {# unsent messages}}',
  lostDrafts: '{n, plural, one {# draft} other {# drafts}}',
  signOutIncomplete: 'Could not confirm that saved credentials were removed. Check device storage and retry.',
  cancel: 'Cancel',
  tasks: 'Tasks',
  notifications: 'Notifications',
  retry: 'Try again',
  reconnecting: 'Reconnecting…',
  callTitle: 'Incoming call',
  callOnComputer: 'Calls are not available on the phone yet. Answer on the website or the desktop app.',
  byPassword: 'Password',
  byCode: 'Email code',
  sendCode: 'Send code',
  resent: 'Sent again',
  name: 'Name',
  haveAccount: 'Have an account? Sign in',
  twoFactorTitle: 'Two-step sign-in',
  waitingText:
    'Your request to join was sent. You can start once an admin approves it; this page goes on by itself then.',
  checkAgain: 'Check again',
  notYet: 'No change yet. Checked at {time}.',
  suspended: 'This account is suspended. Contact an admin.',
  rejected: 'Your request was not approved. Contact an admin if you have questions.',
  openZip: 'Open / share',
  stop: 'Stop',
  submitted: 'Submitted',
  briefsTab: 'Briefs',
  downloadApk: 'Download the new version',
  apkHint:
    'The browser downloads the installer; tap it when it is done. The first time, Android asks to allow installs from the browser. On a Huawei or Honor phone that refuses it, turn off Pure mode (Settings > System & updates > Pure mode) and install again.',
  newVersion: 'Version {v}',
  account: 'Account',
  error: 'Something went wrong',
  imageFailed: 'The picture could not be loaded',
  shotHidden: 'You cannot see this shot, or it was deleted.',
  clientTab: 'Projects',
  guide: 'Project guide',
  readGuide: 'Read the project guide',
  saveFile: 'Save to Downloads',
  savedFile: 'Saved on this phone in Downloads / Model3D',
  shareFile: 'Share…',
  videoFailed: 'The video could not be played',
  savedCopy: 'No connection. This is what the phone saved last.',
  fileReady: 'Downloaded. Tap to open',
  sending: 'Uploading',
  takeOnly: 'Take it, download later',
  downloadAgain: 'Download again',
  zipSpace: 'Space used by task ZIPs',
  zipSpaceFree: 'Delete',
  zipSpaceAsk: 'Delete the task ZIPs on this phone? They stay on the site, and you can download them again.',
  take: 'Take it',
  takeAsk:
    'Take this shot? You are then responsible for it and its clock starts; if you had it before, the clock goes on from then. You can download it later, on this phone or on a computer.',
  connecting: 'Connecting…',
  forwarded: 'Forwarded.',
  deleteAsk: 'Delete this message? It disappears for everyone in this chat and cannot be restored.',
  newMessages: 'New messages',
  toNewest: 'Back to the newest message',
  nothingUnread: 'No unread chats.',
  handInFailed: 'The hand-in did not go through. What was uploaded is kept: press Hand in again to go on.',
  previous: 'Previous',
  next: 'Next',
  manageOnSite: 'Manage on the web page',
  fullGuide: 'Open the full work guide with pictures',
  uploadUnfinished: 'Upload not finished. Open the shot to go on',
  zipUnfinished: 'Download not finished. Open the shot to go on',
  checkWaits: 'Uploaded. Open the shot to see what the check says',
  changeHere: 'Something should change here',
  payDetails: 'See every detail on the web page',
  privacy: 'Privacy',
  agree: 'Agree and continue',
  disagree: 'I don’t agree',
  disagreed: 'The app cannot work without your agreement. You can still use the website.',
  sendReports: 'Send an error report to the platform when something goes wrong',
  jpushPolicy: 'JPush privacy policy',
  pushAsk: 'Hear about new messages, task results and deadlines while the app is closed?',
  pushAskClient: 'Hear about new messages and deliveries while the app is closed?',
  pushAskHow:
    'JPush delivers them. They say who wrote, or which task or project changed, not what was written. You can turn them off under Me.',
  messageSomeone: 'Press ＋ to message someone.',
  turnOn: 'Turn on',
  notNow: 'Not now',
  morePages: 'More pages',
  staySignedIn: 'You stay signed in on this phone for up to 30 days.',
  pushServerMissing: 'The platform has not set up phone notifications yet. Contact your administrator.',
  pushFailed: 'Could not save the notification setting. Check your connection and try again.',
  pushUnavailable: 'Not available in this version',
  serverError: 'The platform had a problem. Try again in a moment.',
  zipNotNeeded:
    'This download cannot go on: the shot has changed, or it is no longer yours. If you still need it, open the shot and take it again.',
  halfRetaken: 'your full-pay time was already over when you took it again',
  micOff: 'Nothing was recorded: Model3D may not use the microphone. Allow it in the phone settings.',
  micDenied: 'Nothing was recorded: Model3D may not use the microphone. Hold the microphone again and choose Allow.',
  clearOrAll: 'Clear the search, or choose “All”.',
  sameZip:
    'This file is as large as the task ZIP on this phone, so it may be the original. Make sure you chose the finished ZIP.',
  otherProject: 'Your next task is in another project. Open it?',
  markedFrames: 'Marked frames ({n}): tap a picture to see it larger',
  checksum: 'Checksum file (.sha256)',
  otherGroup: 'Go to {name} ({n})',
  otherFree: 'See if {name} has free tasks',
  signedOut:
    'You were signed out: your sign-in ran out, your password was changed, or the account was suspended. Sign in again.',
  deliveries: 'Deliveries',
  people: 'People',
  chatsOrPeople: 'Search chats or people',
  language: 'Language',
  phoneLanguage: 'Same as the phone',
  languageLater: 'The app changes its language when the file transfer is over.',
  offlineWork: 'Offline work',
  offlineLead: 'See your shots here. Take, download and hand in finished ZIPs on the offline work page.',
  offlineOpen: 'Take, download or hand in',
  offlineNone: 'Nothing to do or to fix right now.',
  offlineAll: 'See all {n} shots',
  offlineFree: 'Free to take',
};

export type Lang = 'zh' | 'en';
const LANGUAGE = 'm3d.language';
/** The language chosen in the app for this phone; '' follows the phone's */
export function chosenLang(): Lang | '' {
  try {
    const kept = storage.getItemSync(LANGUAGE);
    return kept === 'zh' || kept === 'en' ? kept : '';
  } catch {
    return '';
  }
}
/** The language the app should be in now. Its words are chosen when it starts: another one needs a new start (useAppearance) */
export const wantedLang = (): Lang => chosenLang() || (/^zh/i.test(getLocales()[0]?.languageCode || '') ? 'zh' : 'en');
const choosers = new Set<() => void>();
export function chooseLang(next: Lang | '') {
  storage.setItemSync(LANGUAGE, next);
  for (const tell of choosers) tell();
}
export function onLangChosen(tell: () => void) {
  choosers.add(tell);
  return () => void choosers.delete(tell);
}

export const lang = wantedLang();
export const t: Texts = lang === 'zh' ? zh : en;

// ---- the website's own words (src/services/site-words.ts, copied from the site's locale files by scripts/site-words.mjs)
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
export function fill(s: string, vars: Record<string, unknown>): string {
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
      out += fill(picked, vars);
    }
    i = end + 1;
  }
  return out;
}

/** The website's text for a key ("ui.Bell.markAllRead"), in the app's language; the key itself when the site has none */
export function w(key: string, vars?: Record<string, unknown>): string {
  const raw = site[key];
  if (raw === undefined) return key;
  return vars || raw.includes('{') ? fill(raw, vars || {}) : raw;
}

/** Sentences one after the other: Chinese has no space between them */
export const inARow = (...parts: (string | false)[]) => parts.filter(Boolean).join(lang === 'zh' ? '' : ' ');
