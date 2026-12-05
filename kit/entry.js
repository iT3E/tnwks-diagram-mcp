// Bundled by draw.py setup. The page calls exportToSvg, so the SVG is what Excalidraw itself draws.
import { exportToSvg } from "@excalidraw/excalidraw";
window.exportToSvg = exportToSvg;
window.ready = true;
