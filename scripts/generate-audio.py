"""Generate diacritized Arabic lesson audio (ar-EG-ShakirNeural @ -8% + Sheikh Al-Husary Quran recitation)."""
import asyncio
import json
import os
import subprocess
import sys
import urllib.request
import edge_tts
import imageio_ffmpeg

sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS_DIR = os.path.join(ROOT, "scripts")
AUDIO_DIR = os.path.join(ROOT, "audio")
WORK_DIR = os.path.join(SCRIPTS_DIR, "_work")
os.makedirs(AUDIO_DIR, exist_ok=True)
os.makedirs(WORK_DIR, exist_ok=True)

FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "ar-EG-ShakirNeural"
RATE = "-8%"

with open(os.path.join(SCRIPTS_DIR, "tashkeel-lessons.json"), encoding="utf-8") as f:
    TASHKEEL = json.load(f)

with open(os.path.join(SCRIPTS_DIR, "pronunciation_dict.json"), encoding="utf-8") as f:
    PRON_DICT = json.load(f)


def fix_pronunciation(text: str) -> str:
    for src, dst in PRON_DICT.items():
        text = text.replace(src, dst)
    return text


def run_ff(*args):
    subprocess.run([FF, "-y", "-loglevel", "error", *args], check=True)


def get_husary(surah: int, ayah: int) -> str:
    out = os.path.join(WORK_DIR, f"husary_{surah:03d}{ayah:03d}.mp3")
    if not os.path.exists(out) or os.path.getsize(out) < 500:
        url = f"https://everyayah.com/data/Husary_128kbps/{surah:03d}{ayah:03d}.mp3"
        urllib.request.urlretrieve(url, out)
    return out


async def tts_segment(text: str, out_path: str, sem: asyncio.Semaphore):
    if os.path.exists(out_path) and os.path.getsize(out_path) > 500:
        return
    clean_text = fix_pronunciation(text)
    async with sem:
        for attempt in range(12):
            try:
                tmp = out_path + ".tmp"
                await edge_tts.Communicate(clean_text, VOICE, rate=RATE).save(tmp)
                if os.path.exists(tmp) and os.path.getsize(tmp) > 500:
                    os.replace(tmp, out_path)
                    return
            except Exception as exc:
                if attempt == 11:
                    raise RuntimeError(f"TTS failed for {out_path}: {exc}") from exc
            await asyncio.sleep(min(1.5 + attempt * 0.6, 5.0))


async def build_lesson(lesson_id: str, spec: dict, sem: asyncio.Semaphore):
    out_mp3 = os.path.join(AUDIO_DIR, f"{lesson_id}.mp3")
    if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 1000:
        print(f"SKIP {lesson_id} (exists, {round(os.path.getsize(out_mp3)/1024)} KB)", flush=True)
        return

    seg = spec["segments"]
    plan = [
        ("tts", seg["intro"]),
        ("tts", seg["points"]),
    ]

    for idx, q in enumerate(spec.get("quran", [])):
        prefix = "قَالَ اللَّهُ تَعَالَى، فِي سُورَةِ" if idx == 0 else "وَقَالَ اللَّهُ تَعَالَى، فِي سُورَةِ"
        plan.append(("tts", f"{prefix} {q['surahName']}:"))
        for a in range(q["ayahFrom"], q["ayahTo"] + 1):
            plan.append(("file", get_husary(q["surah"], a)))

    plan.extend([
        ("tts", seg["sunnah"]),
        ("tts", seg["insight"]),
        ("tts", seg["pitfall"]),
        ("tts", seg["microStep"]),
    ])

    tasks = []
    seg_files = []
    for i, (kind, val) in enumerate(plan):
        norm = os.path.join(WORK_DIR, f"{lesson_id}_{i}.wav")
        if kind == "tts":
            raw = os.path.join(WORK_DIR, f"{lesson_id}_{i}_raw.mp3")
            tasks.append(tts_segment(val, raw, sem))
            seg_files.append((raw, norm, True))
        else:
            seg_files.append((val, norm, False))

    await asyncio.gather(*tasks)

    parts = []
    for raw, norm, _ in seg_files:
        run_ff("-i", raw, "-ar", "24000", "-ac", "1", norm)
        parts.append(norm)

    sil = os.path.join(WORK_DIR, "sil.wav")
    if not os.path.exists(sil):
        run_ff("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "0.65", sil)

    lst = os.path.join(WORK_DIR, f"{lesson_id}.txt")
    with open(lst, "w", encoding="utf-8") as f:
        for p in parts:
            f.write(f"file '{p.replace(os.sep, '/')}'\nfile '{sil.replace(os.sep, '/')}'\n")

    run_ff("-f", "concat", "-safe", "0", "-i", lst, "-b:a", "48k", out_mp3)

    # Clean up per-lesson temp files
    for raw, norm, is_tts in seg_files:
        if is_tts and os.path.exists(raw):
            os.remove(raw)
        if os.path.exists(norm):
            os.remove(norm)
    if os.path.exists(lst):
        os.remove(lst)

    kb = round(os.path.getsize(out_mp3) / 1024)
    print(f"OK {lesson_id}.mp3 ({kb} KB)", flush=True)


async def main():
    sem = asyncio.Semaphore(4)
    for lesson_id, spec in TASHKEEL.items():
        await build_lesson(lesson_id, spec, sem)
    print("ALL_DONE", len(TASHKEEL), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
