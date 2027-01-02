export async function downloadPNG(svg: string, filename: string, cancelled: () => boolean) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  let pngUrl: string | undefined;
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not render the chart image."));
      image.src = url;
    });
    if (cancelled()) return;
    const scale = Math.min(2, 16384 / Math.max(image.width, image.height),
      Math.sqrt(16000000 / (image.width * image.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(image.width * scale);
    canvas.height = Math.floor(image.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("PNG export is unavailable in this browser.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value =>
      value ? resolve(value) : reject(new Error("Could not create the PNG file.")), "image/png"));
    if (cancelled()) return;
    pngUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = pngUrl;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(url);
    if (pngUrl) setTimeout(() => URL.revokeObjectURL(pngUrl!), 1000);
  }
}
