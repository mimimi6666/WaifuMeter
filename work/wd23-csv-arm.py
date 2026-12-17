"""Offline linked CSV regression: python -B wd23-csv-arm.py wd22 A | wd23 ABC.

Synthetic settings, identity, generated FAT16 disk and voltage readings only.
No USB, device data, actual sensor timing or flash timing. The firmware's
App::gesture, App::tick, CSV job encoder, poll, FAT and LCD code run on ARM.
"""
from pathlib import Path
import argparse, struct, types, zlib

if not __debug__:
    raise RuntimeError("Assertions required")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("version", choices=["wd22", "wd23"], nargs="?", default="wd23")
parser.add_argument("models", nargs="?", default="A")
parser.add_argument("--queued", action="store_true", help="Exercise a pending tap during actual simulated SPI busy")
args = parser.parse_args()
assert args.models and set(args.models) <= set("ABC")
assert not args.queued or args.version == "wd23"
root = Path(__file__).resolve().parent
path = root / (args.version + "-model-test.py")
m = types.ModuleType("arm_csv")
m.__file__ = str(path)
exec(compile(path.read_text(encoding="utf8"), str(path), "exec"), vars(m))
m.work = root / ("wd23-csv-arm-" + args.version)
m.work.mkdir(parents=True, exist_ok=True)
prior = args.version == "wd22"
appfn = "<opendm40::app::App>::"
jobfn = "<opendm40::csvlog::Job>::"


def verify_log(ns, model, expected):
    """Validate mirrored FAT, LOGS/LOG000.DLG, header & all chunk checksums."""
    disk, u16, u32 = ns["b"], ns["u16"], ns["u32"]
    assert disk[4096:12288] == disk[12288:20480]

    def entry(start, n, name):
        return next(i for i in range(start, start+n, 32) if disk[i:i+11] == name)

    sub = entry(5*4096, 4*4096, b"LOGS       ")
    assert disk[sub+11] & 16
    logdir = (u16(disk, sub+26)+7)*4096
    item = entry(logdir, 4096, b"LOG000  DLG")
    cl = u16(disk, item+26)
    size = u32(disk, item+28)
    assert 2 <= cl < 4089 and u16(disk, 4096+2*cl) >= 65528 and 24 < size < 4096
    block = (cl+7)*4096
    data = bytes(disk[block:block+size])
    assert data[:6] == b"DLG1\x01\x01" and data[12:13] == b"V"
    cursor = 24 + u16(data, 6)
    assert zlib.crc32(data[12:cursor]) == u32(data, 8)
    header = data[24:cursor].decode("ascii")
    assert "DM40"+model in header and "function DC V, range AUTO" in header
    assert header.endswith("time_s,value,unit,flags\r\n")
    assert args.version in header and "started uptime 3.100 s" in header, header
    rows, csv = 0, len(header)
    chunks = []
    while cursor < len(data):
        assert data[cursor:cursor+2] == b"DC"
        end = cursor + 28 + u16(data, cursor+2)
        assert end <= len(data)
        assert zlib.crc32(data[cursor+8:end]) == u32(data, cursor+4)
        assert u32(data, cursor+8) == rows and u32(data, cursor+12) == csv
        count = u16(data, cursor+24)
        chunks.append((u32(data, cursor+20), count))
        rows += count
        csv += u32(data, cursor+16)
        cursor = end
    assert chunks == expected, chunks
    return data


def run(model):
    scenario, lang = {"A": ("base", 0), "B": ("frag", 1), "C": ("pack", 2)}[model]
    ns = m.boot(model, scenario, lang)
    ns["snap"] = True
    u, addr, fb = ns["u"], ns["addr"], ns["fb"]
    app = addr["opendm40::APP"]
    clk, gesture_buf, scratch = 0x1000ffc0, 0x1000ffe0, 0x1000f000
    events = []
    programs = []

    def nor(uc, op, a, n, v, user):
        # boot18-arm models SPI reads, but the sliced SpiFlash::write_step
        # used by csvlog::poll also needs 4 KiB erase and page program.
        tx = ns["tx"]
        if not tx:
            return
        if tx[0] == 0x20 and len(tx) == 4:
            start = int.from_bytes(bytes(tx[1:4]), "big")
            assert start % 4096 == 0 and start+4096 <= len(ns["b"])
            ns["b"][start:start+4096] = bytes([255])*4096
        elif tx[0] == 2 and len(tx) > 4:
            start = int.from_bytes(bytes(tx[1:4]), "big")
            at = start + len(tx)-5
            assert at // 256 == start // 256 and at < len(ns["b"])
            if at == start:
                programs.append(at)
            ns["b"][at] &= v & 255

    u.hook_add(ns["UC_HOOK_MEM_WRITE"], nor, None, 0x4000380c, 0x4000380c)

    def observe(uc, pc, size, key):
        events.append(key)

    for key in ("rec_toggle", "rec_start", "native_dmm", "repaint", "toast"):
        if appfn+key in addr:
            a = addr[appfn+key]
            u.hook_add(ns["UC_HOOK_CODE"], observe, key, a, a)
    a = addr[jobfn+"committed"]
    u.hook_add(ns["UC_HOOK_CODE"], observe, "committed", a, a)

    def call(name, *reg, flush=True):
        for i, value in enumerate(reg):
            u.reg_write(ns["R"+str(i)], value)
        u.reg_write(ns["SP"], 0x1000ff60)
        u.reg_write(ns["LR"], 0x08004011)
        u.ctl_flush_tb()
        u.emu_start(addr[name] | 1, 0x08004010, timeout=15_000_000, count=40_000_000)
        assert u.reg_read(ns["PC"]) == 0x08004010 and u.reg_read(ns["SP"]) == 0x1000ff60, (name, ns["label"](u.reg_read(ns["PC"])))
        if flush:
            call("opendm40::lcd::defer_flush", flush=False)

    def stamp(t):
        u.mem_write(clk, struct.pack("<QII", t, ns["clock"] & 0xffffffff, 0))

    def tick(t):
        # On these LTO images tick has a static App, r0=Clock, r1=can_draw.
        stamp(t)
        call(appfn+"tick", clk, 1)

    def gesture(t, tag=8, xy=(0, 0)):
        # Gesture::SwipeDown after the touch tracker (or tag 1 = Tap).
        stamp(t)
        u.mem_write(gesture_buf, struct.pack("<BB4H", tag, 1, *xy, 0, 0))
        call(appfn+"gesture", app, clk, gesture_buf)

    def row(t, value):
        # Every-reading capture. App::reading and csvlog::push are inlined;
        # call Job::row with elapsed milliseconds, VFP s0 and no flags.
        u.reg_write(ns["UC_ARM_REG_S0"], struct.unpack("<I", struct.pack("<f", value))[0])
        call(jobfn+"row", t, 0, 0, flush=False)

    def poll(t, n):
        for i in range(n):
            call("opendm40::csvlog::poll", t+i, 0, flush=False)

    def area(x0, y0, x1, y1):
        return tuple(fb[y*480+x] for y in range(y0, y1) for x in range(x0, x1))

    def digits():
        return area(7, 96, 260, 175)

    def controls():
        return area(7, 261, 472, 314)

    def marker():
        return area(104, 190, 159, 205)

    def settle(t0):
        # The portrait uses one strip per frame. Sample the lower area as
        # well as the face so an incomplete repaint cannot pass as themed.
        for frame in range(20):
            tick(t0+frame*16)
        for y in (64, 180):
            assert len(set(area(295, y, 428, y+58))) > 24, "portrait incomplete"

    # Start with the linked image's own DC V placeholder. Locate live and
    # shown via the niche check in rec_start, and find provisional by value.
    # Fail closed on an unrecognised compiler layout.
    md = ns["Cs"](ns["CS_ARCH_ARM"], ns["CS_MODE_THUMB"] | ns["CS_MODE_MCLASS"])
    start = addr[appfn+"rec_start"]
    insn = list(md.disasm(bytes(u.mem_read(start, 56)), start))
    field = next(i.op_str for i in insn if i.mnemonic.startswith("ldrb") and "[r0, #" in i.op_str)
    live = app + int(field.split("#")[1].rstrip("]"), 0) - 164
    shown = live-168
    assert u.mem_read(live+164, 1) == u.mem_read(shown+164, 1) == b"\x02"
    call(appfn+"shown_reading", scratch, app, flush=False)
    template = bytearray(u.mem_read(scratch, 168))
    assert template[164] == 1 and template[156] == 1 and template[136] == 2
    assert u.mem_read(ns["u32"](template, 140), ns["u32"](template, 144)) == b"V"
    state = bytes(u.mem_read(app, 0x2000))
    assert state.count(template) == 1
    prov = app + state.index(template)
    u.mem_write(prov+164, b"\x02")
    template[164] = 0

    def set_value(value):
        struct.pack_into("<f", template, 148, value)
        for at in (shown, live):
            u.mem_write(at, bytes(template))
        call(appfn+"draw_reading", app)

    initial = digits()
    set_value(2.5)
    assert digits() != initial, "synthetic reading not shown"
    original, off, first = controls(), marker(), digits()
    ns["save"]("start")
    gesture(3100)
    ns["save"]("toast")
    assert events.count("rec_start") == events.count("rec_toggle") == 1, events
    row(100, 1.5)
    row(200, 2.5)
    poll(3400, 40)
    check = [(100, 2)]
    verify_log(ns, model, check)
    if prior:
        tick(4800)
    else:
        settle(4650)
    ns["save"]("running")
    on = marker()
    assert (controls() != original) == prior, events
    if not prior:
        assert on != off and digits() == first
    tick(5500)
    ns["save"]("blink")
    if not prior:
        assert marker() != on and marker() != off, "missing REC blink"
        strip = area(7, 205, 262, 255)
        rec = marker()
        gesture(5550, 1, (100, 220))
        tick(5580)
        assert area(7, 205, 262, 255) != strip and marker() == rec
        ns["save"]("trend")
        gesture(5750, 1, (250, 249))
        tick(5780)
        assert area(7, 205, 262, 255) == strip and marker() == rec
        if args.queued:
            gesture(5900, 1, (100, 220))
            tick(5950)
            trend = area(7, 205, 262, 255)
            assert trend != strip
    # Commit while recording, following a normal 60 s interval. Poll once
    # to enter writing(), then deliver a reading before it completes.
    row(61500, 3.5)
    before_writes = len(programs)
    poll(65200, 1)
    assert len(programs) > before_writes and events.count("committed") == 1
    before_digits = digits()
    ns["reads"].clear()
    set_value(3.5)
    if not prior:
        assert not ns["reads"] and digits() == before_digits, "digit I/O during commit"
    if args.queued:
        # The hardware hook returns WIP=1 for the SPI status register.
        # Keep the pending tap out of the fallback English rendering path.
        ns["force_busy"] = True
        gesture(65201, 1, (100, 220))
        tick(65202)
        assert area(7, 205, 262, 255) == trend, "strip changed while flash was busy"
        assert not ns["reads"] and digits() == before_digits, "external reads while busy"
        ns["force_busy"] = False
    else:
        tick(65201)
    ns["save"]("committing")
    assert (controls() != original) == prior
    poll(65203, 40)
    assert events.count("committed") == 2
    check.append((61500, 1))
    verify_log(ns, model, check)
    tick(65300)
    ns["save"]("resumed")
    if not prior:
        assert digits() != before_digits and controls() == original, "pending digits did not flush"
    if args.queued:
        assert area(7, 205, 262, 255) == strip, "previous 3-column labels not restored exactly"
    row(62500, 4.5)
    gesture(66000)
    poll(66020, 40)
    check.append((62500, 1))
    data = verify_log(ns, model, check)
    assert events.count("committed") == 3
    tick(66100)
    ns["save"]("saved")
    settle(67800)
    ns["save"]("after")
    assert controls() == original and marker() == off, events
    assert events.count("rec_toggle") == 2 and events.count("rec_start") == 1, events
    assert events.count("toast") == 2, events
    if not prior:
        assert "native_dmm" not in events, events
    for name in [b"WDRAGON DAT", b"WDANIM  DAT", b"WDSKIN  DAT", b"WDLANG  DAT"]:
        if name in ns["preserved"]:
            assert ns["file_at"](ns["b"], name) == ns["preserved"][name]
    print("PASS", args.version, model, "WD22 fallback reproduced" if prior else "portrait, REC blink, trend toggle, deferred digits, restored",
          "busy SPI tap queued & restored pixel-for-pixel," if args.queued else "",
          "2 swipes, 3 commits, 4 rows, CRC OK,", len(data), "bytes", events, flush=True)


if __name__ == "__main__":
    print(m.image.name, m.sha(m.image), flush=True)
    for model in args.models:
        run(model)
