using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

// Only send input to controls belonging to the isolated installer process.
public static class Wizard {
  private delegate bool EnumProc(IntPtr h, IntPtr param);
  [DllImport("user32")] static extern bool EnumWindows(EnumProc fn, IntPtr p);
  [DllImport("user32")] static extern bool EnumChildWindows(IntPtr h, EnumProc fn, IntPtr p);
  [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder sb,int n);
  [DllImport("user32",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h,uint m,int w,StringBuilder s);
  [DllImport("user32",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h,uint m,int w,string s);
  [DllImport("user32")] static extern bool PostMessage(IntPtr h,uint m,int w,int l);
  [DllImport("user32")] static extern IntPtr GetDlgItem(IntPtr h,int id);
  [DllImport("user32")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32")] static extern bool ShowWindow(IntPtr h,int n);
  [DllImport("user32")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y,int w,int height, uint flags);
  [DllImport("user32")] static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
  [DllImport("user32")] static extern bool GetWindowRect(IntPtr h,out Rectangle bounds);
  [DllImport("user32")] static extern bool SetProcessDPIAware();
  static void Check(bool value,string message){if(!value)throw new Exception(message);}
  static IntPtr Find(IntPtr parent,int pid,string name,string text){
    IntPtr found=IntPtr.Zero;
    EnumProc callback=delegate(IntPtr h,IntPtr p){
      uint wp;
      GetWindowThreadProcessId(h,out wp);
      if(wp!=pid)return true;
      var cls=new StringBuilder(100);
      GetClassName(h,cls,100);
      if(cls.ToString()!=name)return true;
      var buf=new StringBuilder(1024);
      SendMessage(h,13,1024,buf);
      if(!buf.ToString().Contains(text))return true;
      found=h;return false;
    };
    if(parent==IntPtr.Zero)EnumWindows(callback,IntPtr.Zero);
    else EnumChildWindows(parent,callback,IntPtr.Zero);
    return found;
  }
  static void Capture(IntPtr hwnd,string file){
    // Another application may have minimized the desktop during decompression.
    if(IsIconic(hwnd)){
      ShowWindow(hwnd,4);
      SetWindowPos(hwnd,IntPtr.Zero,-16000,-16000,0,0,0x55);
      Thread.Sleep(360);
    }
    Rectangle r;
    Check(GetWindowRect(hwnd,out r) && r.Height-r.Y>200,"window rect");
    using(var bitmap=new Bitmap(r.Width-r.X,r.Height-r.Y,PixelFormat.Format24bppRgb))
    using(var graphics=Graphics.FromImage(bitmap)){
      var handle=graphics.GetHdc();
      bool ok=PrintWindow(hwnd,handle,2);
      graphics.ReleaseHdc(handle);
      Check(ok,"PrintWindow");
      bitmap.Save(file,ImageFormat.Png);
    }
  }
  static void Wait(Func<bool> fn,string failure,int seconds){
    var deadline=DateTime.Now.AddSeconds(seconds);
    while(!fn()){
      if(DateTime.Now>deadline)throw new Exception(failure);
      Thread.Sleep(100);
    }
  }
  static int State(IntPtr h){return (int)SendMessage(h,0xF0,0,"");}
  static void SetOption(IntPtr h,bool yes){
    Check(State(h)==1,"option must be checked by default");
    if(!yes)SendMessage(h,0xf5,0,"");
    Check(State(h)==(yes?1:0),"checkbox failed");
  }
  public static void Test(int pid,string folder,string dest,bool options){
    SetProcessDPIAware();
    IntPtr h=IntPtr.Zero,edit=IntPtr.Zero;
    Wait(delegate{
      h=Find(IntPtr.Zero,pid,"#32770","NoteSlide");
      return h!=IntPtr.Zero && (edit=Find(h,pid,"Edit",""))!=IntPtr.Zero;
    },"wizard page missing",15);
    var next=GetDlgItem(h,1);
    var shortcut=Find(h,pid,"Button","\u684c\u9762");
    var assoc=Find(h,pid,"Button",".noteslide");
    Check(shortcut!=IntPtr.Zero && assoc!=IntPtr.Zero && assoc==Find(h,pid,"Button",".nstpl"),"options missing");
    Check(Find(h,pid,"Button","\u6d4f\u89c8")!=IntPtr.Zero,"browse missing");
    // Give Windows a drawable surface without taking focus or occupying any monitor.
    SetWindowPos(h,IntPtr.Zero,-16000,-16000,0,0,0x55);
    SendMessage(edit,12,0,dest);
    Thread.Sleep(320);
    if(options)Capture(h,folder+@"\wizard.png");
    SetOption(shortcut,options);
    SetOption(assoc,options);
    PostMessage(h,273,1,next.ToInt32());
    IntPtr launch=IntPtr.Zero;
    Wait(delegate{
      launch=Find(h,pid,"Button","\u7acb\u5373\u8fd0\u884c");
      return launch!=IntPtr.Zero && IsWindowEnabled(launch)&& IsWindowEnabled(next);
    },"finish page missing",45);
    Thread.Sleep(900);
    if(options)Capture(h,folder+@"\wizard_finished.png");
    SetOption(launch,options);
    PostMessage(h,273,1,next.ToInt32());
  }
}
