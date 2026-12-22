using System;
using System.Drawing;
using System.Runtime.InteropServices;

// Ask Windows for icon index zero (the Explorer and shortcut default),
// independently from the PE resource library used by the packager.
public static class IconResources {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  private static extern uint PrivateExtractIcons(string path, int index, int width, int height,
      out IntPtr icon, out uint id, uint count, uint flags);
  [DllImport("user32.dll")]
  private static extern bool DestroyIcon(IntPtr icon);

  public static double BlueFraction(string path, int size) {
    IntPtr handle;
    uint id;
    if (PrivateExtractIcons(path, 0, size, size, out handle, out id, 1, 0) != 1 || handle == IntPtr.Zero)
      throw new InvalidOperationException("Missing Windows icon index 0");
    try {
      using (var bitmap = Icon.FromHandle(handle).ToBitmap()) {
        if (bitmap.Width != size || bitmap.Height != size) throw new InvalidOperationException("Unexpected icon size");
        int count = 0;
        for (int y=0; y<size; y++) for (int x=0; x<size; x++) {
          Color c = bitmap.GetPixel(x,y);
          if (c.A > 230 && c.B > 215 && c.G > 75 && c.G < 180 && c.R < 84) count++;
        }
        return (double)count / (size*size);
      }
    } finally { DestroyIcon(handle); }
  }
}
