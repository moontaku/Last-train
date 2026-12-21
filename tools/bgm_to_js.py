"""배경음악 WAV를 file:// 에서도 끊김 없이 반복 재생할 수 있도록 JS 데이터 파일로 바꿉니다.

index.html을 브라우저에서 바로 열면(file://) 브라우저가 음악 파일을 직접 읽지 못하게 막아서,
Web Audio(끊김 없는 반복)를 쓰려면 같은 내용을 <script>로 불러올 수 있는 JS 파일이 필요합니다.

곡을 바꾸면 한 번 실행하세요 (프로젝트 폴더에서):
    python tools/bgm_to_js.py assets/audio/last-train-bgm-train-v2.wav
→ assets/audio/last-train-bgm-train-v2.wav.js 가 생깁니다. js/bgm.js 의 SRC 이름도 맞춰 주세요.
"""
import base64
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("사용법: python tools/bgm_to_js.py assets/audio/곡이름.wav")
    src = Path(sys.argv[1])
    data = base64.b64encode(src.read_bytes()).decode("ascii")
    out = src.with_name(src.name + ".js")
    out.write_text(
        "/* 자동 생성 파일: tools/bgm_to_js.py 로 만든 " + src.name + " 데이터 (직접 고치지 마세요) */\n"
        "window.LAST_TRAIN_BGM_DATA = window.LAST_TRAIN_BGM_DATA || {};\n"
        "window.LAST_TRAIN_BGM_DATA[" + repr(src.name).replace("'", '"') + "] = \"" + data + "\";\n",
        encoding="utf-8",
    )
    print(f"{out}  ({out.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
