import {Fragment} from 'react';
import {mountRows} from './mount-rows';

import type {Announcement, Poster} from './announcement-contract';

interface Actions {
  titleParts: (title: string) => readonly {text: string; match: boolean}[];
  dateLabel: (date: string) => string;
  review: (url: Announcement['sourceUrl'], poster: Poster) => void;
  readArticle: (url: string) => void;
}

function AnnouncementLink({label, url}: {label: string; url?: string | null}) {
  return url ? <a className="secondary ui-action-link" href={url} target="_blank" rel="noopener noreferrer">{label}</a> : null;
}

function AnnouncementRow({notice, actions}: {notice: Announcement; actions: Actions}) {
  const {sourceUrl, sourceName, publishedAt, articles: savedArticles} = notice;
  const articles = savedArticles ?? [];
  const meta = [sourceName, publishedAt ? '发布 ' + actions.dateLabel(publishedAt) : null].filter(Boolean).join('，');
  const upstream = (notice.articleOrigins?.[articles[0]] ?? notice.origins)?.[0]?.url;
  const original = sourceUrl && articles.includes(sourceUrl) ? upstream : sourceUrl;
  return (
    <article className="pool-announcement-row">
      <div className="pool-announcement-identity">
        <strong>{actions.titleParts(notice.title).map(({text, match}, i) =>
          match ? <mark key={i} className="workbench-search-match">{text}</mark> : text
        )}</strong>
        {meta && <p>{meta}</p>}
      </div>
      {notice.posters?.map((poster, i) => (
        <button key={i} type="button" className="secondary" onClick={() => actions.review(sourceUrl, poster)}>
          {'核对海报岗位（' + poster.roles.length + '）'}
        </button>
      ))}
      <AnnouncementLink label="查看公告原文" url={original}/>
      {articles.map((url, i) => url && (
        <Fragment key={i}>
          <AnnouncementLink label="公众号原文" url={url}/>
          <button type="button" className="secondary" onClick={() => actions.readArticle(url)}>读取此公告</button>
        </Fragment>
      ))}
      {notice.applications?.map((url, i) => <AnnouncementLink key={i} label="投递入口" url={url}/>)}
    </article>
  );
}

// The pool also hosts native job rows, company tables and read states. Hand the
// same element back to the controller before any of those take ownership.
export function mountAnnouncementList(host: HTMLElement, rows: readonly Announcement[], actions: Actions) {
  return mountRows(host, rows, (notice, i) => <AnnouncementRow key={i} notice={notice} actions={actions}/>);
}
