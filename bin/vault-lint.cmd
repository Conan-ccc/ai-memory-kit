@echo off
rem Wrapper: vault-lint [args]  (put this folder on PATH)
node "%~dp0../tools/vault-lint.mjs" %*
