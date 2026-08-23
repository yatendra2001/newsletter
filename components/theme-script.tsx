/**
 * Resolve the theme before first paint.
 *
 * Runs synchronously in <head>, so there is never a flash of the wrong
 * background.
 *
 * Light is the default, deliberately, not the OS preference. This site is
 * paper first; dark is the alternative, available from the footer and
 * remembered once chosen. Someone who has never expressed a preference gets
 * light even on a dark-mode machine.
 */
const script = `(function(){try{
var s=localStorage.getItem('theme');
document.documentElement.setAttribute('data-theme',s==='dark'?'dark':'light');
}catch(e){document.documentElement.setAttribute('data-theme','light')}})()`

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />
}
