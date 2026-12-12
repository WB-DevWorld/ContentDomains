# Windows OpenSSH access for Cursor

The owner corrected the access details on 9 December 2026. Use these existing
keys and root accounts; they supersede the earlier ubuntu login instructions.

| Environment | SSH command | Public application |
| --- | --- | --- |
| Staging | `ssh -i ~/.ssh/hetzner-FLAIROC root@49.12.212.170` | staging.matlao.com |
| Production | `ssh -i ~/.ssh/prod-hetzner-server root@49.13.152.39` | matlao.com |

Cursor already has access to these hosts according to the owner. Test the
existing access first when host work resumes. This documentation correction did
not test either connection. Key paths refer to the operator's local device; a
separate environment does not automatically have these keys. No server password,
private key, B2 key or identity client
secret should be copied into chat, a Cursor prompt, a commit or a screenshot.

**ssh-agent unlocks and holds private SSH keys. It does not store a server
account password.** An encrypted private key can be unlocked interactively
through ssh-add; the terminal asks for its passphrase.

## Existing keys

Open PowerShell **as Administrator** once to enable the Windows service:

```powershell
Get-Service ssh-agent | Set-Service -StartupType Automatic
Start-Service ssh-agent
Get-Service ssh-agent
```

Then use a normal PowerShell terminal under the same Windows account that runs
Cursor. Load the existing keys for the environments you will operate. Do not
generate a replacement key if the current one already works.

```powershell
ssh-add "$env:USERPROFILE\.ssh\hetzner-FLAIROC"
ssh-add "$env:USERPROFILE\.ssh\prod-hetzner-server"
ssh-add -l
ssh -i "$env:USERPROFILE\.ssh\hetzner-FLAIROC" -o IdentitiesOnly=yes -o BatchMode=yes root@49.12.212.170 "whoami"
ssh -i "$env:USERPROFILE\.ssh\prod-hetzner-server" -o IdentitiesOnly=yes -o BatchMode=yes root@49.13.152.39 "whoami"
```

Both remote identity checks should print root. On a first-ever connection,
verify the server's host-key fingerprint through its provider console, then
complete an interactive SSH connection before the BatchMode check. Never solve
a host-key warning by disabling checking.

If Cursor's terminal cannot use a key that works in PowerShell, inspect
Get-Command ssh and ensure it uses the intended Windows OpenSSH client under the
same Windows user. WSL and a remote development container do not automatically
share the Windows agent. Configure that environment deliberately; do not copy a
private key into the repository or enable blanket agent forwarding.

Optional aliases in the existing user SSH config (append; do not overwrite):

```sshconfig
Host matlao-staging
    HostName 49.12.212.170
    User root
    IdentityFile ~/.ssh/hetzner-FLAIROC
    IdentitiesOnly yes
    ForwardAgent no

Host matlao-production
    HostName 49.13.152.39
    User root
    IdentityFile ~/.ssh/prod-hetzner-server
    IdentitiesOnly yes
    ForwardAgent no
```

Source: [Microsoft OpenSSH key management](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_keymanagement).

