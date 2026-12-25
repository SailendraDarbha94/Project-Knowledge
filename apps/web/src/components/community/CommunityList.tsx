'use client';

import {
  COMMUNITY_SORTS,
  communitySortSchema,
  REALMS,
  realmSlugSchema,
  type CommunityCard,
  type CommunitySort,
  type RealmSlug,
} from '@yggdrasil/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type CSSProperties } from 'react';
import { Note, useTask } from '@/components/account/AccountDialog';
import { listCommunity } from '@/lib/community/api';
import { formatCount, formatDay } from '@/lib/format';
import { communityHref, personalTreeHref } from '@/lib/links';
import { useBlockedHandles } from './account';

const SORT_LABELS: Record<CommunitySort, string> = { newest: 'Newest', likes: 'Most liked' };

/** How many of its storylines a card names. */
const NAMED = 4;
/** For a tree whose storylines have no colour of their own to lend. */
const GOLD = '#ffcf7a';

function Card({ card }: { card: CommunityCard }) {
  const rest = card.storylines.length - NAMED;
  return (
    <Link
      href={personalTreeHref({ id: card.id, published: true })}
      className="story-card"
      style={{ '--branch': card.storylines[0]?.color ?? GOLD } as CSSProperties}
    >
      <p className="eyebrow">By @{card.authorHandle}</p>
      {card.realm && (
        <p
          className="story-card__realm"
          style={{ '--realm': REALMS[card.realm].color } as CSSProperties}
        >
          {REALMS[card.realm].name}
        </p>
      )}
      <h2>{card.title}</h2>
      {card.about && <p className="story-card__about">{card.about}</p>}
      <ul className="story-card__threads">
        {card.storylines.slice(0, NAMED).map((storyline, index) => (
          <li key={index} style={{ '--branch': storyline.color } as CSSProperties}>
            {storyline.title}
          </li>
        ))}
        {rest > 0 && <li>and {rest} more</li>}
      </ul>
      <dl className="stats">
        <div>
          <dt>Likes</dt>
          <dd>{formatCount(card.likeCount)}</dd>
        </div>
        <div>
          <dt>Comments</dt>
          <dd>{formatCount(card.commentCount)}</dd>
        </div>
        <div>
          <dt>Published</dt>
          <dd>
            <time dateTime={card.publishedAt}>{formatDay(card.publishedAt.slice(0, 10))}</time>
          </dd>
        </div>
      </dl>
    </Link>
  );
}

function Cards({ sort, realm }: { sort: CommunitySort; realm: RealmSlug | null }) {
  const blocked = useBlockedHandles();
  const [cards, setCards] = useState<CommunityCard[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const more = useTask();

  useEffect(() => {
    let cancelled = false;
    listCommunity(sort, realm).then(
      (page) => {
        if (cancelled) return;
        setCards(page.items);
        setCursor(page.nextCursor);
        setFailed(false);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sort, realm]);

  const loadMore = () =>
    void more.run(async () => {
      const page = await listCommunity(sort, realm, cursor);
      setCards((all) => {
        // One that was liked meanwhile may have moved from one page to the next.
        const seen = new Set(all?.map(({ id }) => id));
        return [...(all ?? []), ...page.items.filter(({ id }) => !seen.has(id))];
      });
      setCursor(page.nextCursor);
    });

  if (!cards) {
    return (
      <p className="tag-sheet__empty" role={failed ? 'alert' : undefined}>
        {failed ? 'The trees could not be loaded. Reload the page to try again.' : 'Loading…'}
      </p>
    );
  }
  const shown = cards.filter((card) => !blocked.has(card.authorHandle));
  if (shown.length === 0 && !cursor) {
    return (
      <p className="tag-sheet__empty">
        {realm
          ? `Nobody has published a tree under ${REALMS[realm].name} yet.`
          : 'Nobody has published a tree yet.'}{' '}
        To be the first, open one of your own under “My trees” and choose Publish.
      </p>
    );
  }
  return (
    <ol className="tag-strip">
      {shown.map((card) => (
        <li key={card.id}>
          <Card card={card} />
        </li>
      ))}
      {cursor && (
        <li>
          <button type="button" className="more-card" disabled={more.busy} onClick={loadMore}>
            More trees →
          </button>
          <Note message={more.message} />
        </li>
      )}
    </ol>
  );
}

/** The trees people published, in the order and from the realm that the address names. */
export function CommunityList() {
  const params = useSearchParams();
  const sort = communitySortSchema.catch('newest').parse(params.get('sort'));
  const realm = realmSlugSchema.safeParse(params.get('realm')).data ?? null;

  return (
    <section className="tag-sheet">
      <header className="tag-sheet__head">
        <div>
          <h1>Community</h1>
          <p>Trees people made and chose to publish. Nobody has reviewed what they wrote.</p>
        </div>
        <div className="tag-sheet__filters">
          <nav className="sorts" aria-label="Show trees from">
            <Link href={communityHref(sort)} aria-current={realm === null ? 'true' : undefined}>
              All
            </Link>
            {realmSlugSchema.options.map((slug) => (
              <Link
                key={slug}
                href={communityHref(sort, slug)}
                aria-current={realm === slug ? 'true' : undefined}
              >
                {REALMS[slug].name}
              </Link>
            ))}
          </nav>
          <nav className="sorts" aria-label="Sort trees">
            {COMMUNITY_SORTS.map((option) => (
              <Link
                key={option}
                href={communityHref(option, realm)}
                aria-current={option === sort ? 'true' : undefined}
              >
                {SORT_LABELS[option]}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <Cards key={`${sort}:${realm}`} sort={sort} realm={realm} />
    </section>
  );
}
