import { BadgeCheck, ClipboardList, Clock, Eye, MapPin, Pin, Star } from 'lucide-react';
import { whereLabel } from '../lib/cities';
import { categoryOf, eventImage, formatWhen, type Coords, type EventSummary } from '../lib/events';
import { AvatarStack, CertaintyLabel, Tag, cx } from './ui';

export function goingLabel(n: number) {
  return n === 0 ? 'Sois le premier à y aller' : `${n} y ${n > 1 ? 'vont' : 'va'}`;
}

export default function EventCard({
  event,
  from,
  onOpen,
  headingLevel = 2,
  pinned = false,
}: {
  event: EventSummary;
  from: Coords;
  onOpen: (id: number) => void;
  /** Level of the card title, so it nests under the section headings around it. */
  headingLevel?: 2 | 3 | 4;
  /** Paid « Épinglé » card at the top of the home page: green, impossible to miss. */
  pinned?: boolean;
}) {
  const Title = `h${headingLevel}` as const;
  const cat = categoryOf(event.type);
  const km = whereLabel(event, from);
  const going = Number(event.participant_count) || 0;

  return (
    <button
      type="button"
      onClick={() => onOpen(event.id)}
      className={cx(
        'text-left w-full rounded-xl p-gutter-md shadow-card flex flex-col gap-gutter-md active:scale-[0.99] transition duration-120 ease-state hover:shadow-float',
        pinned ? 'bg-[#effaf2] border-2 border-success' : 'bg-surface-container-lowest border border-surface-container',
      )}
    >
      <div className="relative w-full h-44 rounded-md overflow-hidden bg-surface-container">
        <img src={eventImage(event)} alt="" loading="lazy" className="w-full h-full object-cover" />
        {/* Side by side when they fit, the distance goes under when the town name is long: never on top of each other. */}
        <div className="absolute inset-x-gutter-sm top-gutter-sm flex flex-wrap items-start justify-between gap-gutter-xs">
          <Tag>
            <cat.icon size={14} aria-hidden />
            {cat.label}
          </Tag>
          {km && (
            <Tag tone="white" className="ml-auto tabular-nums">
              {km}
            </Tag>
          )}
        </div>
        {pinned ? (
          <Tag tone="green" className="absolute bottom-gutter-sm left-gutter-sm">
            <Pin size={14} aria-hidden />
            Épinglé
          </Tag>
        ) : (
          Boolean(Number(event.featured)) && (
            <Tag className="absolute bottom-gutter-sm left-gutter-sm bg-primary text-on-primary">
              <Star size={14} aria-hidden />À la une
            </Tag>
          )
        )}
        {Boolean(Number(event.registration_required)) && (
          <Tag tone="white" className="absolute bottom-gutter-sm right-gutter-sm">
            <ClipboardList size={14} aria-hidden />
            Sur inscription
          </Tag>
        )}
      </div>

      <div className="flex flex-col gap-gutter-xs px-gutter-xs">
        <Title className="font-title text-title-lg text-on-surface line-clamp-2">{event.name}</Title>
        {Boolean(Number(event.host_organizer)) ? (
          <p className="flex items-center gap-gutter-xs text-success font-label text-label-md">
            <BadgeCheck size={15} className="shrink-0" aria-hidden />
            Organisateur vérifié
          </p>
        ) : (
          <p className="flex items-center gap-gutter-xs text-on-surface-variant font-label text-label-md">
            <Eye size={15} className="shrink-0" aria-hidden />
            Repéré par un membre
          </p>
        )}
        <p className="flex items-center gap-gutter-xs text-on-surface-variant font-body text-body-sm">
          <Clock size={15} className="text-primary shrink-0" aria-hidden />
          {formatWhen(event)}
        </p>
        <p className="flex items-center gap-gutter-xs text-on-surface-variant font-body text-body-sm">
          <MapPin size={15} className="text-primary shrink-0" aria-hidden />
          <span className="truncate">{event.location}</span>
        </p>
      </div>

      <div className={cx('flex items-center justify-between px-gutter-xs pt-gutter-sm border-t', pinned ? 'border-success/25' : 'border-surface-container')}>
        <span className="flex items-center gap-gutter-sm">
          <AvatarStack count={going} size={26} />
          <span className={cx('font-label text-label-md tabular-nums', going ? 'text-primary' : 'text-on-surface-variant')}>{goingLabel(going)}</span>
        </span>
        <CertaintyLabel value={event.food_certainty} />
      </div>
    </button>
  );
}
