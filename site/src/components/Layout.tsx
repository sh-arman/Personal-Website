import type { ComponentChildren } from 'preact';
import { SiteProvider, type SiteContext } from './context.ts';
import { Icon } from './Icon.tsx';
import { Profiles } from './Profiles.tsx';
import { cvLinks, Sidebar } from './Sidebar.tsx';

interface LayoutProps { site: SiteContext; current?: 'home' | 'about' | 'news' | 'publications' | 'projects' | 'experience' | 'blog' | 'cv'; children: ComponentChildren }

export function Layout({ site, current, children }: LayoutProps) {
  const { content, base } = site;
  const pages: [string, string, boolean][] = [
    ['news', 'News', content.news.length > 0],
    ['publications', 'Publications', content.publications.length > 0],
    ['projects', 'Projects', content.projects.length > 0],
    ['experience', 'Experience', content.experience.length > 0],
    ['blog', 'Blog', content.posts.length > 0],
  ];
  return (
    <SiteProvider value={site}>
      <a class="skip" href="#content">Skip to content</a>
      <div class="shell">
        <Sidebar brief={current !== 'home'} />
        <nav class="nav" aria-label="Main">
          <button class="menu" type="button" data-menu aria-expanded="false" aria-controls="menu"><Icon name="menu" />Menu</button>
          <ul id="menu">
            <li><a href={current === 'home' ? '#about' : base} data-section="about">Home</a></li>
            {pages.filter(([, , shown]) => shown).map(([id, label]) => (
              <li key={id}><a href={`${base}${id}/`} data-section={id} aria-current={id === current ? 'page' : undefined}>{label}</a></li>
            ))}
            <li><a href={current === 'home' ? '#contact' : `${base}#contact`} data-section="contact">Contact</a></li>
            {cvLinks(content) && <li><a href={`${base}cv/`} aria-current={current === 'cv' ? 'page' : undefined}>CV</a></li>}
          </ul>
          <div class="progress" data-progress aria-hidden="true" />
        </nav>
        <main id="content" tabIndex={-1}>{children}</main>
        <footer class="footer"><Profiles />© {new Date().getFullYear()} {content.profile.fullName}</footer>
      </div>
    </SiteProvider>
  );
}
