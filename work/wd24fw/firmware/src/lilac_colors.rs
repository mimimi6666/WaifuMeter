//! White dragon colour roles for the RGB565 panel. Signal and alert colours stay with their owners.
#![allow(dead_code)]

pub const NIGHT: u16 = 0x1064;
pub const HEADER: u16 = 0x20C6;
/// Channel label background keeps the meter palette legible at all nine settings.
pub const CHANNEL_BAR: u16 = 0x314A;
pub const CARD: u16 = 0x2928;
pub const KEY: u16 = 0x418A;
pub const DIVIDER: u16 = 0x5A2D;
pub const FRAME: u16 = 0xB53B;
pub const PAPER: u16 = 0xFFDF;
pub const MUTED: u16 = 0xBD9B;
pub const SOFT: u16 = 0xB519;
pub const LILAC: u16 = 0xDDFF;
pub const PICK: u16 = 0xDDFF;
pub const ACTION: u16 = 0x6211;
pub const PRESS: u16 = 0x8294;
pub const TAB: u16 = 0x49CD;
pub const FIELD: u16 = 0x20C6;
pub const MINT: u16 = 0x87BB;
pub const PANEL: u16 = 0xE6DE;
pub const NOTE: u16 = 0xFE0D;
pub const AMBER: u16 = 0xFC40;
pub const PALE: u16 = 0xF75F;

#[inline]
pub const fn on(bg: u16) -> u16 {
    if bg == PICK { NIGHT } else { PAPER }
}
