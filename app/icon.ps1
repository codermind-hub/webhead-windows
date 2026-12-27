$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.IO; using System.Runtime.InteropServices;
public static class ShellIcon {
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap); }
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
  [StructLayout(LayoutKind.Sequential)] struct HEADER { public int size, width, height; public short planes, bits;
    public int compression, sizeImage, xppm, yppm, used, important, m1, m2, m3; }
  [DllImport("shell32.dll", CharSet=CharSet.Unicode, PreserveSig=false)] static extern void SHCreateItemFromParsingName(
    string name, IntPtr ctx, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IFactory item);
  [DllImport("gdi32.dll")] static extern int GetDIBits(IntPtr dc, IntPtr bmp, uint start, uint lines, byte[] bits, ref HEADER info, uint usage);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr w);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr w, IntPtr dc);
  public static string Png(string name, int side) {
    Guid iid = typeof(IFactory).GUID; IFactory item; IntPtr hbm;
    SHCreateItemFromParsingName(name, IntPtr.Zero, ref iid, out item);
    SIZE size; size.cx = side; size.cy = side;
    Marshal.ThrowExceptionForHR(item.GetImage(size, 4, out hbm));
    IntPtr dc = GetDC(IntPtr.Zero);
    try {
      HEADER h = new HEADER(); h.size = 40;
      GetDIBits(dc, hbm, 0, 0, null, ref h, 0);
      int w = h.width, ht = Math.Abs(h.height);
      h.height = -ht; h.planes = 1; h.bits = 32; h.compression = 0;
      byte[] px = new byte[w * ht * 4];
      GetDIBits(dc, hbm, 0, (uint)ht, px, ref h, 0);
      using (Bitmap b = new Bitmap(w, ht, PixelFormat.Format32bppPArgb))
      using (MemoryStream ms = new MemoryStream()) {
        BitmapData d = b.LockBits(new Rectangle(0, 0, w, ht), ImageLockMode.WriteOnly, b.PixelFormat);
        Marshal.Copy(px, 0, d.Scan0, px.Length); b.UnlockBits(d);
        b.Save(ms, ImageFormat.Png);
        return Convert.ToBase64String(ms.ToArray());
      }
    } finally { ReleaseDC(IntPtr.Zero, dc); DeleteObject(hbm); }
  }
}
'@
# Input: base64 of a JSON list. Output: one base64 PNG per line, blank when an app has no icon.
$json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
foreach ($item in (ConvertFrom-Json $json)) {
  try { [Console]::Out.WriteLine([ShellIcon]::Png($item, [int]$env:WEBHEAD_SIZE)) } catch { [Console]::Out.WriteLine('') }
}
