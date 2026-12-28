@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title Cap nhat PGame

echo.
echo ============ CAP NHAT PGAME ============
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo Chua cai Node.js, hoac chua mo lai cua so sau khi cai.
  goto :fail
)
if not exist "package.json" (
  echo Hay de file update.bat trong thu muc du an quiz-game, cung cho voi package.json.
  goto :fail
)

rem ---------- 1. Tim file zip cap nhat ----------
set "ZIP=%~1"
if not defined ZIP (
  for /f "delims=" %%F in ('dir /b /o-d "%USERPROFILE%\Downloads\quiz-game*.zip" 2^>nul') do (
    if not defined ZIP set "ZIP=%USERPROFILE%\Downloads\%%F"
  )
)
if not defined ZIP (
  echo Khong thay file quiz-game*.zip trong thu muc Downloads.
  set /p "ZIP=Keo tha file zip vao day roi bam Enter: "
)
set "ZIP=%ZIP:"=%"
if not exist "%ZIP%" goto :nozip
echo File cap nhat: %ZIP%
echo.

rem ---------- 2. Giai nen ra thu muc tam ----------
set "TMPX=%TEMP%\pgame-update-%RANDOM%%RANDOM%"
mkdir "%TMPX%" >nul 2>&1
set "PG_ZIP=%ZIP%"
set "PG_TMP=%TMPX%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath $env:PG_ZIP -DestinationPath $env:PG_TMP -Force"
if errorlevel 1 goto :unzipfail
set "SRC="
if exist "%TMPX%\quiz-game\package.json" set "SRC=%TMPX%\quiz-game"
if not defined SRC if exist "%TMPX%\package.json" set "SRC=%TMPX%"
if not defined SRC goto :badzip

rem ---------- 3. Sao luu ban hien tai ----------
set "STAMP=backup"
for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%i"
set "BK=%CD%\.backup\%STAMP%"
echo Sao luu ban hien tai vao: %BK%
robocopy "%CD%" "%BK%" /E /XD node_modules .wrangler dist .backup .git /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto :bkfail

rem ---------- 4. Ghi de ma nguon moi (giu nguyen wrangler.jsonc, .dev.vars, node_modules, du lieu thu tren may) ----------
echo Dang cap nhat ma nguon...
robocopy "%SRC%" "%CD%" /E /XD node_modules .wrangler dist .backup /XF wrangler.jsonc .dev.vars update.bat /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto :copyfail

rem ---------- 5. Cai thu vien va kiem tra nhanh ----------
echo.
echo Dang cai thu vien ^(npm install^)...
call npm install --no-audit --no-fund
if errorlevel 1 goto :npmfail
echo.
echo Dang kiem tra ma nguon...
call npm run typecheck
if errorlevel 1 goto :checkfail

rem ---------- 6. Don dep ----------
rmdir /s /q "%TMPX%" >nul 2>&1

echo.
echo ============================================
echo  Da cap nhat xong. Ban cu duoc luu o:
echo  %BK%
echo ============================================
echo.
echo  1 = Chay thu tren may ^(npm run dev, bam Ctrl+C de dung^)
echo  2 = Dua len web, roi dua len GitHub ^(nen chon^)
echo  3 = Chi dua len web
echo  4 = Xong, khong lam gi them
echo.
choice /c 1234 /n /m "Chon 1, 2, 3 hoac 4: "
if errorlevel 4 goto :done
if errorlevel 3 goto :deploy
if errorlevel 2 goto :deploygit
if errorlevel 1 goto :dev
goto :done

:dev
call npm run dev
goto :done

:deploygit
set "PG_ALSO_GIT=1"

:deploy
echo.
echo Dang dua len web. Neu duoc hoi "apply migration" thi chon Yes.
call npm run deploy
if errorlevel 1 goto :deployfail
echo.
echo Da dua len web xong.
if defined PG_ALSO_GIT goto :gitonly
goto :cleanup

:gitonly
echo.
echo Dang dua len GitHub...
set "PG_NOPAUSE=1"
call "%~dp0push-github.bat"
if errorlevel 1 goto :gitfail
goto :cleanup

:cleanup
rem Cap nhat thanh cong: xoa file zip da dung, chi khi no nam dung trong thu muc Downloads
set "ZDIR="
for %%F in ("%ZIP%") do set "ZDIR=%%~dpF"
if /i not "%ZDIR%"=="%USERPROFILE%\Downloads\" goto :done
del /f /q "%ZIP%" >nul 2>&1
if exist "%ZIP%" goto :delfail
echo.
echo Da xoa file cap nhat trong Downloads.
goto :done

:delfail
echo.
echo Khong xoa duoc file cap nhat, ban co the tu xoa: %ZIP%
goto :done

:done
echo.
pause
exit /b 0

:nozip
echo Khong tim thay file: %ZIP%
goto :fail

:unzipfail
echo Khong giai nen duoc file zip. File co the bi hong, hay tai lai.
goto :fail

:badzip
echo File zip khong dung cau truc du an, khong thay package.json.
goto :fail

:bkfail
echo Sao luu that bai, dung lai de khong lam mat du lieu.
goto :fail

:copyfail
echo Ghi de that bai. Ban cu van con trong: %BK%
goto :fail

:npmfail
echo npm install bi loi. Hay luu lai nguyen van thong bao o tren de tra cuu.
goto :fail

:checkfail
echo Kiem tra ma nguon bao loi. CHUA dua len web.
echo Muon quay lai ban cu: chep noi dung thu muc %BK% de len thu muc nay.
goto :fail

:deployfail
echo Dua len web bi loi, nen CHUA dua len GitHub. Hay luu lai nguyen van thong bao o tren de tra cuu.
goto :fail

:gitfail
echo.
echo Ma nguon da cap nhat ^(va dua len web neu ban chon^), nhung buoc dua len GitHub bi loi.
echo Hay luu lai nguyen van thong bao o tren de tra cuu. Co the chay lai rieng push-github.bat.
pause
exit /b 1

:fail
echo.
echo ===== CAP NHAT CHUA HOAN TAT =====
if defined TMPX rmdir /s /q "%TMPX%" >nul 2>&1
pause
exit /b 1
