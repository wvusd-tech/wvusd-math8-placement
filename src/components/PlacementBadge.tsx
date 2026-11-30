import { getPlacementBadgeClasses } from '../utils/placement';

interface PlacementBadgeProps {
  placement: string;
  emptyLabel?: string;
}

export function PlacementBadge({
  placement,
  emptyLabel = 'Pending Grade',
}: PlacementBadgeProps) {
  const label = placement.trim() || emptyLabel;
  const classes = getPlacementBadgeClasses(placement.trim());

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${classes}`}
    >
      {label}
    </span>
  );
}
