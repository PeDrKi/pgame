@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title PGame - Dua code len GitHub

where git >nul 2>nul
if errorlevel 1 goto :nogit
if not exist package.json goto :nopkg

if not exist ".git" (
  echo Tao kho Git moi trong thu muc nay...
  git init -b main
  if errorlevel 1 goto :fail
)

rem An toan: tuyet doi khong dua file ma bi mat len GitHub
git ls-files --error-unmatch .dev.vars >nul 2>nul
if not errorlevel 1 goto :leak

set "GEM="
for /f "delims=" %%a in ('git config user.email') do set "GEM=%%a"
if not defined GEM goto :askid
:added
git add -A
set "MSG=%~1"
if not defined MSG set "MSG=Cap nhat PGame"
git diff --cached --quiet
if not errorlevel 1 goto :remote
if exist COMMIT_MSG.txt goto :commitfile
set "MSG=%~1"
if not defined MSG set "MSG=Cap nhat PGame"
git commit -m "%MSG%"
if errorlevel 1 goto :fail
goto :remote

:commitfile
git commit -F COMMIT_MSG.txt
if errorlevel 1 goto :fail

:remote
git remote get-url origin >nul 2>nul
if errorlevel 1 goto :askurl
goto :push

:askid
echo Git can biet ten va email cua ban (chi hoi mot lan, dung email cua tai khoan GitHub).
set "GN="
set "GE="
set /p "GN=Ten cua ban: "
set /p "GE=Email: "
if not defined GN goto :fail
if not defined GE goto :fail
git config --global user.name "%GN%"
git config --global user.email "%GE%"
goto :added

:askurl
echo.
echo Chua co dia chi GitHub. Hay tao kho TRONG (Private) tren github.com/new roi dan dia chi vao day.
echo Vi du: https://github.com/TEN-BAN/pgame.git
set "URL="
set /p "URL=Dia chi kho: "
if not defined URL goto :fail
git remote add origin "%URL%"
if errorlevel 1 goto :fail

:push
echo.
echo Dang day len GitHub (neu hien cua so dang nhap thi dang nhap tai khoan GitHub)...
git push -u origin main
if errorlevel 1 goto :fail
echo.
echo Xong. Code da len GitHub.
echo.
if not defined PG_NOPAUSE pause
exit /b 0

:nogit
echo Chua cai Git. Tai tai https://git-scm.com/download/win roi chay lai.
goto :fail

:nopkg
echo Hay chep file nay vao thu muc du an (cung cho voi package.json).
goto :fail

:leak
echo CANH BAO: file .dev.vars (chua ma bi mat) dang nam trong Git. Dung lai.
echo Chay: git rm --cached .dev.vars   roi chay lai file nay.
goto :fail

:fail
echo.
echo Co loi. Hay chup/dan nguyen van thong bao o tren cho tro ly.
echo.
if not defined PG_NOPAUSE pause
exit /b 1
