@echo off
color 6
echo [--------------------------]
echo [ BUILDING DEV BLD SDSG----]
echo [-----BY: MAHDIISDUMB------]
echo [--------------------------]
echo COMPILE
node REL
if errorlevel 1 (
    echo RTRN 0
    pause
    exit /b 1
)
echo MOV ZIP GOTO D:\
node DEVMOV
echo NO ERR
pause