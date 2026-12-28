// What a person is told before the app contacts anyone, and what they agreed to on this phone (screens/account/Privacy.tsx).
// The text says what the app does today, in plain words: change it together with the code. It is no lawyer's text: have one
// check it, and the company behind JPush, before a release. NOTICE goes up when people have to agree again.
import storage from 'expo-sqlite/kv-store';
import { lang } from './i18n';

const NOTICE = 1;
const KEY = 'm3d.privacy';

/** What was agreed to on this phone; null: nothing yet, or an older notice */
export function consent(): { reports: boolean } | null {
  try {
    const kept = JSON.parse(storage.getItemSync(KEY) || 'null');
    return kept?.notice === NOTICE ? { reports: kept.reports === true } : null;
  } catch {
    return null;
  }
}
/** reports: error reports may be sent too */
export function agree(reports: boolean) {
  storage.setItemSync(KEY, JSON.stringify({ notice: NOTICE, at: new Date().toISOString(), reports }));
}

export const JPUSH_POLICY = 'https://www.jiguang.cn/license/privacy';

type Text = { title: string; lead: string; parts: [title: string, text: string][] };
const zh: Text = {
  title: '使用前请先阅读',
  lead: '这个应用是工作平台的手机端。下面说明它使用哪些信息、用来做什么。',
  parts: [
    [
      '平台收到什么',
      '你的账号信息，以及你在应用里发送的消息、语音、文件、任务成果和意见，与你在网站上使用时相同。平台还会记录登录时间和网络地址、手机品牌和型号、系统语言、应用版本，以及本次安装的随机编号，用来保护账号和提供更新。',
    ],
    [
      '手机上保存什么',
      '最近的聊天、任务，以及你下载的文件，这样没有网络时也能查看。登录凭证保存在系统的安全存储中。退出登录后，它们会从应用中删除（没有网络时，登录凭证会在安全存储中保留到平台得知你已退出为止，只用于结束这次登录）；你自己另存到手机里的文件不受影响。',
    ],
    [
      '手机权限',
      '相机、照片和麦克风只在你拍照、选图或录音时使用；通知用来显示文件传输的进度，以及你打开的消息提醒。应用会先征求你的许可。',
    ],
    [
      '手机通知（可选）',
      '你打开通知后才会启用，由极光推送（深圳市和讯华谷信息技术有限公司）发送。它会收到本机的设备标识、型号、系统和网络信息，以及通知上的文字：谁发来消息、哪个镜头或项目有变化。消息内容不会发给它。位置、Wi-Fi 和 SIM 卡信息的收集已关闭。为了及时送达，它可能随手机启动，或由其他使用极光的应用唤起。',
    ],
    ['错误报告（可选）', '你勾选后，应用出错时会把错误类型、应用版本和你的账号编号发给平台，不包含任何内容或文件名。'],
    [
      '你的选择',
      '通知和错误报告可以随时在「我的」里打开或关闭。想查看、更正或删除你的信息，或不再同意以上内容，请在聊天中联系管理员。',
    ],
  ],
};
const en: Text = {
  title: 'Please read this first',
  lead: 'This app is the phone side of your work platform. This is the information it uses, and what for.',
  parts: [
    [
      'What the platform receives',
      'Your account, and what you send here: messages, voice messages, files, task results and comments, the same as on the website. It also records when and from which network address you sign in, your phone’s make and model, its language, the app’s version and a random number for this installation, to protect your account and offer updates.',
    ],
    [
      'What stays on this phone',
      'Recent chats, tasks and the files you download, so that you can read them without a connection. Your sign-in is kept in the phone’s secure storage. Signing out deletes all of it from the app (without a connection, the sign-in stays in the secure storage until the platform has been told that you signed out, and serves only for that); files you saved elsewhere on the phone stay.',
    ],
    [
      'Phone permissions',
      'The camera, photos and microphone are used only while you take a photo, pick one or record. Notifications show the progress of a file transfer, and the alerts you turn on. The app asks you first.',
    ],
    [
      'Phone notifications (optional)',
      'They start only when you turn them on. JPush (Shenzhen Hexun Huagu Information Technology Co., Ltd.) delivers them. It receives this phone’s device identifiers, model, system and network, and the words on the notification: who wrote to you, or which shot or project changed. It never receives the message itself. Collecting your location, Wi-Fi and SIM details is switched off. To deliver in time, it may start with the phone or be woken by another app that uses JPush.',
    ],
    [
      'Error reports (optional)',
      'If you tick this, the app tells the platform the type of an error, the app’s version and your account number when something goes wrong. Never any content or file name.',
    ],
    [
      'Your choices',
      'You can turn notifications and error reports on or off under Me at any time. To see, correct or delete your information, or if you no longer agree, contact an administrator in Chats.',
    ],
  ],
};
export const privacyText = lang === 'zh' ? zh : en;
