/**
 * The look of a menu of a workspace's folders (a new terminal's, the Git tab's repositories): as
 * wide as its longest name, up to a limit past which a name is cut with its full path on hover,
 * one line a row, and scrolling when there are more than fit.
 */
export const FOLDER_MENU =
  'w-max min-w-[220px] max-w-[min(340px,90vw)] max-h-[min(380px,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto rounded-[10px] p-1.5'

/** A row of it: its icon, its name, and where it sits when it is not at the top. */
export const FOLDER_ROW =
  'gap-2.5 rounded-[7px] px-2.5 py-[7px] text-[13px] text-[var(--soromi-text-dim)] focus:text-[var(--soromi-text)] [&_svg]:size-[14px]'

/** The quiet line over the rows saying what picking one does. */
export const FOLDER_HEADING =
  'px-2.5 pt-1 pb-1.5 font-normal text-[11.5px] text-[var(--soromi-text-faint)]'
