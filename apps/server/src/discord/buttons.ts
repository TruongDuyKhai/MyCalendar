import {
  ActionRow,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonComponent,
  ButtonStyle,
  type TopLevelComponent,
} from 'discord.js';
import type { NotifyAction } from '../notifier/notifier';

const BUTTON_STYLES: Record<NonNullable<NotifyAction['style']>, ButtonStyle> = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

/** Xếp nút thành các hàng (tối đa 5 nút mỗi hàng). */
function toRows(buttons: ButtonBuilder[]) {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + 5)));
  }
  return rows;
}

/** Chuyển actions thành các hàng nút. */
export function buildButtonRows(actions: NotifyAction[] = []) {
  return toRows(
    actions.map((a) =>
      new ButtonBuilder()
        .setCustomId(a.id)
        .setLabel(a.label)
        .setStyle(BUTTON_STYLES[a.style ?? 'secondary']),
    ),
  );
}

/** Dựng lại các nút của một tin nhắn, chỉ giữ nút có customId thoả `keep` (ví dụ gỡ nút đã bấm). */
export function keepButtons(
  components: readonly TopLevelComponent[],
  keep: (customId: string) => boolean,
) {
  const buttons = components
    .flatMap((row) => (row instanceof ActionRow ? row.components : []))
    .filter(
      (c): c is ButtonComponent =>
        c instanceof ButtonComponent && c.customId !== null && keep(c.customId),
    )
    .map((c) => ButtonBuilder.from(c));
  return toRows(buttons);
}
