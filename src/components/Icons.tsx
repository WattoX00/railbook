import type { SVGProps } from 'react';

const base: SVGProps<SVGSVGElement> = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const make = (d: string) =>
  function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg {...base} {...props}>
        <path d={d} />
      </svg>
    );
  };

export const IconPlus = make('M8 3v10M3 8h10');
export const IconCheck = make('M3 8.5l3.2 3L13 4.5');
export const IconX = make('M4 4l8 8M12 4l-8 8');
export const IconChevron = make('M4 6l4 4 4-4');
export const IconBack = make('M10 3L5 8l5 5');
export const IconMenu = make('M2.5 4.5h11M2.5 8h11M2.5 11.5h11');
export const IconTrash = make('M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5');
export const IconSearch = make('M7 12a5 5 0 100-10 5 5 0 000 10zM11 11l3 3');
export const IconCalendar = make('M3 4.5h10v8.5H3zM3 7h10M5.5 2.5v3M10.5 2.5v3');
export const IconLock = make('M4 7.5h8V13H4zM5.5 7.5V5.5a2.5 2.5 0 015 0v2');
export const IconCopy = make('M5.5 5.5h7v7h-7zM3.5 10.5v-7h7');
export const IconLink = make('M6.5 9.5a2.5 2.5 0 003.5 0l2-2a2.5 2.5 0 00-3.5-3.5l-.7.7M9.5 6.5a2.5 2.5 0 00-3.5 0l-2 2a2.5 2.5 0 003.5 3.5l.7-.7');
export const IconExternal = make('M9 3h4v4M13 3L7.5 8.5M11 9v3.5H3.5V5H7');
export const IconRefresh = make('M13 8a5 5 0 11-1.5-3.5M13 2.5v3h-3');
export const IconNote = make('M3 3h10v7.5H8L5 13v-2.5H3z');
export const IconSave = make('M3 3h8l2 2v8H3zM5.5 3v3h4V3M5.5 13V9.5h5V13');
export const IconHelp = make('M6 6.2a2 2 0 113 1.7c-.6.4-1 .8-1 1.6M8 11.8v.1');
export const IconSun = make('M8 5.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zM8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9');
export const IconMoon = make('M12.5 9.5A5 5 0 016.5 3.5a5 5 0 106 6z');
export const IconBranch = make('M5 2.5v8M5 13.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM11 5.5a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM11 5.5c0 3-6 2-6 5');
export const IconPR = make('M4.5 5v6M4.5 3.2a1.5 1.5 0 100 .01zM4.5 12.8a1.5 1.5 0 100 .01zM11.5 12.8a1.5 1.5 0 100 .01zM11.5 11V7.5a2 2 0 00-2-2H7.5M9 4l-1.5 1.5L9 7');
export const IconCommit = make('M8 10.2a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4zM1.5 8h4.3M10.2 8h4.3');
export const IconIssue = make('M8 14a6 6 0 100-12 6 6 0 000 12zM8 5v3.5M8 10.8v.1');
export const IconDownload = make('M8 2.5v8M4.8 7.5L8 10.7l3.2-3.2M3 13h10');
export const IconSignOut = make('M6.5 3H3v10h3.5M10 5.5L12.5 8 10 10.5M12.5 8H6');
export const IconNodes = make('M4 4.2a1.7 1.7 0 100 .01zM12 4.2a1.7 1.7 0 100 .01zM8 12a1.7 1.7 0 100 .01zM5.4 5.2l1.8 5.2M10.6 5.2L8.8 10.4M5.7 4h4.6');
export const IconToday = make('M3 4.5h10v8.5H3zM3 7h10M8 9.2v2');
export const IconUpcoming = make('M3 4.5h10v8.5H3zM3 7h10M6 10h4');
export const IconBacklog = make('M3 4h10M3 8h10M3 12h6');
export const IconBlocked = make('M8 14a6 6 0 100-12 6 6 0 000 12zM3.8 3.8l8.4 8.4');
export const IconAll = make('M3 3.5h4v4H3zM9 3.5h4v4H9zM3 9.5h4v4H3zM9 9.5h4v4H9z');
export const IconDone = make('M8 14a6 6 0 100-12 6 6 0 000 12zM5.5 8.2l1.8 1.8 3.2-3.5');
