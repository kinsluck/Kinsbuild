; Kinsbuild —— 单文件自解压版
; 双击后在后台解压到 %LOCALAPPDATA%\Kinsbuild\<版本>，随即启动本体；
; 第二次起检测到已经解压过，直接启动，不再重复解压。
; 编译：makensis /DSRC=<打包目录> /DOUTFILE=<输出路径> single.nsi

Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef VER
  !define VER "1.27.0"
!endif
!ifndef SRC
  !define SRC "dist-win\Kinsbuild-v1.27.0"
!endif
!ifndef OUTFILE
  !define OUTFILE "dist-win\Kinsbuild-v1.27.0-单文件.exe"
!endif

!define APPEXE "Kinsbuild-v${VER}.exe"

Name "Kinsbuild ${VER}"
OutFile "${OUTFILE}"
Icon "nsh-icon.ico"
RequestExecutionLevel user
SilentInstall silent
AutoCloseWindow true
CRCCheck on

VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "Kinsbuild"
VIAddVersionKey "FileDescription" "Kinsbuild"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "MIT"

InstallDir "$LOCALAPPDATA\Kinsbuild\v${VER}"

Section "Launch"
  ; 已经解压过就不重复解压，直接跑（换版本会进新目录，自然重解压）
  IfFileExists "$INSTDIR\${APPEXE}" already
    SetOutPath "$INSTDIR"
    File /r "${SRC}\*.*"
  already:
  Exec '"$INSTDIR\${APPEXE}"'
SectionEnd
