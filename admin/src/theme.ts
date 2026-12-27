/** Light unless dark was chosen here before. */
export type Theme = 'light' | 'dark';
export const savedTheme = (): Theme => (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light');
export function setTheme(theme: Theme) {
  localStorage.setItem('theme', theme);
  document.documentElement.dataset.theme = theme;
}
