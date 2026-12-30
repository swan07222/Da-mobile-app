// Android's own dialogs ("Sign out?", "Remove from team?") take their buttons from the app's theme, which without this is the
// stock teal in capitals. Here they are written as the words are, in the colour of the dialog's own text. Not a colour of the
// app's with a night twin (values-night): a dialog looked that twin up as by day in dark mode, dark letters on dark.
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

const BUTTONS = ['buttonBarPositiveButtonStyle', 'buttonBarNegativeButtonStyle', 'buttonBarNeutralButtonStyle'];
const item = (name, value) => ({ $: { name }, _: value });

module.exports = config =>
  withAndroidStyles(config, c => {
    const { resources } = c.modResults;
    const styles = (resources.style ?? []).filter(x => !x.$.name.startsWith('AppDialog'));
    resources.style = [
      ...styles,
      {
        // (an overlay: the rest of the dialog stays as the screen's theme has it)
        $: { name: 'AppDialog', parent: 'ThemeOverlay.AppCompat.Dialog.Alert' },
        item: BUTTONS.map(name => item(name, '@style/AppDialogButton')),
      },
      {
        $: { name: 'AppDialogButton', parent: 'Widget.AppCompat.Button.ButtonBar.AlertDialog' },
        item: [item('android:textAllCaps', 'false'), item('android:textColor', '?android:attr/textColorPrimary')],
      },
    ];
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'alertDialogTheme',
      value: '@style/AppDialog',
    });
    return c;
  });
