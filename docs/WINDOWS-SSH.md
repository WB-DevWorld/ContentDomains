# Windows OpenSSH access for Cursor

The owner assigned:

| Environment | SSH target | Public application |
| --- | --- | --- |
| Staging | ubuntu@49.12.212.170 | staging.matlao.com |
| Production | ubuntu@49.13.152.39 | matlao.com |

Cursor already has access to these hosts according to the owner. Test the
existing access first. No server password, private key, B2 key or identity client
secret should be copied into chat, a Cursor prompt, a commit or a screenshot.

**ssh-agent unlocks and holds private SSH keys. It does not store a server
account password.** An encrypted private key can be unlocked interactively
through ssh-add; the terminal asks for its passphrase.

## Existing key

Open PowerShell **as Administrator** once to enable the Windows service:

```powershell
Get-Service ssh-agent | Set-Service -StartupType Automatic
Start-Service ssh-agent
Get-Service ssh-agent
```

Then use a normal PowerShell terminal under the same Windows account that runs
Cursor. Replace the example filename with the existing private-key path.
Do not generate a replacement key if the current one already works.

```powershell
ssh-add "$env:USERPROFILE\.ssh\id_ed25519"
ssh-add -l
ssh -o BatchMode=yes ubuntu@49.12.212.170 "whoami"
ssh -o BatchMode=yes ubuntu@49.13.152.39 "whoami"
```

Both remote identity checks should print ubuntu. On a first-ever connection,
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
    User ubuntu
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
    ForwardAgent no

Host matlao-production
    HostName 49.13.152.39
    User ubuntu
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
    ForwardAgent no
```

## If only password access exists

Generate a separate key with a passphrase in the user's normal terminal:

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\matlao_deploy_ed25519" -C "Matlao deployment"
ssh-add "$env:USERPROFILE\.ssh\matlao_deploy_ed25519"
```

Install only its .pub file on each host using the existing authenticated server
session or provider console. Preserve other authorized_keys entries. The .ssh
directory should be mode 700 and authorized_keys mode 600. Enter any initial
account password directly into SSH's interactive prompt, never an agent message.
Then repeat the BatchMode checks with that key and update the alias IdentityFile.

Source: [Microsoft OpenSSH key management](https://learn.microsoft.com/en-us/windows-server/administration/openssh/openssh_keymanagement).

