# overlay.ps1 —— dsh-attention-card 的“独立置顶小窗”（WPF，Windows 自带 PowerShell 即可）。
# 由宿主插件用 -STA 拉起；每 500ms 轮询本地桥 127.0.0.1:47823/state：
#   有待处理项 → 显示（Topmost，永远压在其他应用上面）；没有 → 隐藏。
# 点按钮 → POST /answer → 页面里的插件把答复交给对应的 pending 交互。
param([int]$Port = 47823)

$ErrorActionPreference = 'Stop'

# 高 DPI：必须在创建任何 WPF 窗口之前设置。否则在 125% / 150% / 175% 缩放的屏幕上，
# 整个窗口会被系统按位图放大（字发虚、像素低）。先要 per-monitor v2，失败再退回。
$script:DPI_RESULT = 'not-tried'
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class DshDpi {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("shcore.dll")] public static extern int SetProcessDpiAwareness(int value);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("shcore.dll")] public static extern int GetProcessDpiAwareness(IntPtr hProcess, out int awareness);
}
'@
  $dpiOk = $false
  try { $dpiOk = [DshDpi]::SetProcessDpiAwarenessContext([IntPtr]::new(-4)) } catch {}
  if ($dpiOk) { $script:DPI_RESULT = 'per-monitor-v2' }
  if (-not $dpiOk) {
    try { $script:DPI_RESULT = 'shcore=' + [DshDpi]::SetProcessDpiAwareness(2) } catch { $script:DPI_RESULT = 'shcore-threw' }
  }
  if (-not $dpiOk) {
    try { if ([DshDpi]::SetProcessDPIAware()) { $script:DPI_RESULT = $script:DPI_RESULT + ' / system-aware' } } catch {}
  }
} catch { $script:DPI_RESULT = 'failed: ' + $_.Exception.Message }

Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase

# Windows 11 的 DWM 圆角：不透明窗口（ClearType 清晰）也能有系统原生圆角。
# DWMWA_WINDOW_CORNER_PREFERENCE(33) = DWMWCP_ROUND(2)。Win10 上这个调用会失败，
# 那时退回 SetWindowRgn 的圆角裁剪。
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class DshDwm {
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
  [DllImport("user32.dll")] public static extern bool SetWindowRgn(IntPtr hwnd, IntPtr hRgn, bool redraw);
  [DllImport("gdi32.dll")] public static extern IntPtr CreateRoundRectRgn(int left, int top, int right, int bottom, int w, int h);
}
'@
} catch {}

$script:BASE = "http://127.0.0.1:$Port"
$tmp = $env:TEMP
if (-not $tmp) { try { $tmp = [System.IO.Path]::GetTempPath() } catch {} }
if (-not $tmp) { $tmp = $env:USERPROFILE }
if (-not $tmp) { $tmp = '.' }
$script:LOG = Join-Path $tmp 'dsh-attention-card-overlay.log'
try { Set-Content -LiteralPath $script:LOG -Value '' -Encoding UTF8 } catch {}

function Write-Log([string]$text) {
  try { Add-Content -LiteralPath $script:LOG -Value ((Get-Date).ToString('HH:mm:ss') + ' ' + $text) -Encoding UTF8 } catch {}
}

try {
  $aw = -1
  try { [void][DshDpi]::GetProcessDpiAwareness([IntPtr]::Zero, [ref]$aw) } catch {}
  Write-Log ('dpi: ' + $script:DPI_RESULT + ' awareness=' + $aw)
} catch {}

function Get-Json([string]$path) {
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [System.Text.Encoding]::UTF8
  $wc.Proxy = $null
  $text = $wc.DownloadString($script:BASE + $path)
  return ($text | ConvertFrom-Json)
}

$script:submissions = @{}
function Submit-Answer($value) {
  $key = [string]$value.key
  if ($script:submissions.ContainsKey($key)) { return }
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [System.Text.Encoding]::UTF8
  $wc.Proxy = $null
  $wc.Headers.Add('Content-Type', 'application/json; charset=utf-8')
  $json = $value | ConvertTo-Json -Depth 8 -Compress
  $task = $wc.UploadStringTaskAsync([Uri]($script:BASE + '/answer'), 'POST', $json)
  $script:submissions[$key] = @{ client = $wc; task = $task; until = [DateTime]::UtcNow.AddSeconds(5) }
  $script:lastSig = ''
  $window.Hide()
}

function Brush([string]$hex) {
  return [System.Windows.Media.SolidColorBrush]::new([System.Windows.Media.ColorConverter]::ConvertFromString($hex))
}

# 主题配色：默认深色（和 DSH 深色主题一致），客户端每 600ms 会把真实 scheme 推过来切换。
# 数值取自 dsh-client-ui-theme 的 dark/light token：
#   dark:  bg-overlay=#61666b  label-primary=#f9fafb  label-secondary=#cfd3d6  brand(deepseek)=#5686fe  warn=#f59e0b
#   light: bg-overlay=#e9ecf2  label-primary=#0f1115  label-secondary=#61666b  brand=#4176e6          warn=#f59e0b
$script:THEMES = @{
  dark = @{ bg = '#61666b'; layer2 = '#2c2c2e'; fg = '#f9fafb'; fg2 = '#cfd3d6'; border = '#74787d'; btnBg = '#f9fafb'; btnFg = '#151517'; accent = '#5686fe'; warn = '#f59e0b'; warnTint = '#27241f'; askTint = '#1b2b4a' }
  light = @{ bg = '#e9ecf2'; layer2 = '#ffffff'; fg = '#0f1115'; fg2 = '#61666b'; border = '#d2d6dc'; btnBg = '#0f1115'; btnFg = '#ffffff'; accent = '#4176e6'; warn = '#b7791f'; warnTint = '#fbefd9'; askTint = '#e6effe' }
}
$script:scheme = 'dark'
$script:c = $script:THEMES['dark']

function Hex([string]$key) {
  return [string]$script:c[$key]
}

function C([string]$key) {
  return Brush (Hex $key)
}

function Label([string]$value, [double]$size, [string]$color) {
  $tb = New-Object System.Windows.Controls.TextBlock
  $tb.Text = $value
  $tb.FontSize = $size
  $tb.Foreground = Brush $color
  $tb.TextWrapping = [System.Windows.TextWrapping]::Wrap
  return $tb
}

$script:BtnTemplate = [System.Windows.Markup.XamlReader]::Parse(@'
<ControlTemplate xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="Button">
  <Border x:Name="bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="8" Padding="{TemplateBinding Padding}">
    <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center" />
  </Border>
  <ControlTemplate.Triggers>
    <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="bd" Property="Opacity" Value="0.84" /></Trigger>
    <Trigger Property="IsEnabled" Value="False"><Setter TargetName="bd" Property="Opacity" Value="0.5" /></Trigger>
  </ControlTemplate.Triggers>
</ControlTemplate>
'@)

function FlatButton([string]$text, [string]$bg, [string]$fg, [string]$border = '#00000000') {
  $b = New-Object System.Windows.Controls.Button
  $b.Content = $text
  $b.Background = Brush $bg
  $b.Foreground = Brush $fg
  $b.BorderBrush = Brush $border
  $b.BorderThickness = [System.Windows.Thickness]::new(1)
  $b.Padding = [System.Windows.Thickness]::new(12, 0, 12, 0)
  $b.Height = 30
  $b.FontSize = 12.5
  $b.Cursor = [System.Windows.Input.Cursors]::Hand
  $b.Template = $script:BtnTemplate
  return $b
}

try {
  $settingsPath = Join-Path $env:LOCALAPPDATA 'dsh-attention-card\settings.json'
  $choices = [ordered]@{
    '位置' = @('右下角','左下角','右上角','左上角','居中')
    '宽度' = @('372','320','480')
    '不透明度' = @('100%','90%','80%','70%')
    '审批提示音' = @('开启','关闭')
  }
  $prefs = @{}
  $saved = $null
  if (Test-Path -LiteralPath $settingsPath) {
    try { $saved = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json }
    catch { Write-Log ('settings: ' + $_.Exception.Message) }
  }
  foreach ($group in $choices.Keys) {
    $prefs[$group] = $choices[$group][0]
    if ($saved -and $choices[$group] -contains $saved.$group) { $prefs[$group] = [string]$saved.$group }
  }
  $window = New-Object System.Windows.Window
  $window.WindowStyle = [System.Windows.WindowStyle]::None
  $window.AllowsTransparency = $true
  $window.Background = C 'bg'
  $window.Topmost = $true
  $window.ShowInTaskbar = $false
  $window.ShowActivated = $false
  $window.ResizeMode = [System.Windows.ResizeMode]::NoResize
  $window.SizeToContent = [System.Windows.SizeToContent]::Height
  $window.FontFamily = [System.Windows.Media.FontFamily]::new('Microsoft YaHei UI, Segoe UI')
  $window.UseLayoutRounding = $true
  # 不透明窗口才能用 ClearType（透明分层窗口只能灰度抗锯齿，所以之前字发虚）。
  # Display 格式对小字号更锐利，和浏览器里的聊天窗一致。
  [System.Windows.Media.TextOptions]::SetTextFormattingMode($window, [System.Windows.Media.TextFormattingMode]::Display)
  [System.Windows.Media.TextOptions]::SetTextRenderingMode($window, [System.Windows.Media.TextRenderingMode]::ClearType)

  $card = New-Object System.Windows.Controls.Border
  $card.CornerRadius = [System.Windows.CornerRadius]::new(12)
  $card.Background = C 'bg'
  $card.BorderBrush = C 'border'
  $card.BorderThickness = [System.Windows.Thickness]::new(1)
  $card.Margin = [System.Windows.Thickness]::new(0)
  $card.Padding = [System.Windows.Thickness]::new(14, 12, 14, 14)

  $body = New-Object System.Windows.Controls.StackPanel
  $scroll = New-Object System.Windows.Controls.ScrollViewer
  $scroll.VerticalScrollBarVisibility = 'Auto'
  $scroll.HorizontalScrollBarVisibility = 'Disabled'
  $scroll.Content = $body
  $card.Child = $scroll
  $window.Content = $card

  function Position-Window {
    try {
      $area = [System.Windows.SystemParameters]::WorkArea
      $position = $prefs['位置']
      $left = $area.Right - $window.ActualWidth - 2
      $top = $area.Bottom - $window.ActualHeight - 2
      if ($position.StartsWith('左')) { $left = $area.Left + 2 }
      if ($position.Contains('上')) { $top = $area.Top + 2 }
      if ($position -eq '居中') {
        $left = $area.Left + ($area.Width - $window.ActualWidth) / 2
        $top = $area.Top + ($area.Height - $window.ActualHeight) / 2
      }
      if ($left -lt $area.Left) { $left = $area.Left }
      if ($top -lt $area.Top) { $top = $area.Top }
      $window.Left = $left
      $window.Top = $top
    } catch { Write-Log ('position: ' + $_.Exception.Message) }
  }
  $window.Add_SizeChanged({ Position-Window })

  function Apply-Preferences {
    $area = [System.Windows.SystemParameters]::WorkArea
    $window.MaxHeight = $area.Height - 4
    $window.Width = [Math]::Min([double]$prefs['宽度'], $area.Width - 4)
    $window.Opacity = [double]($prefs['不透明度'].TrimEnd('%')) / 100
    Position-Window
  }
  Apply-Preferences

  $menu = New-Object System.Windows.Controls.ContextMenu
  foreach ($group in $choices.Keys) {
    $section = New-Object System.Windows.Controls.MenuItem
    $section.Header = $group
    foreach ($option in $choices[$group]) {
      $choice = New-Object System.Windows.Controls.MenuItem
      $choice.Header = $option
      $choice.IsCheckable = $true
      $choice.IsChecked = $prefs[$group] -eq $option
      $choice.Add_Click({
        param($sender, $event)
        $prefs[$sender.Parent.Header] = $sender.Header
        foreach ($entry in $sender.Parent.Items) { $entry.IsChecked = $entry -eq $sender }
        Apply-Preferences
        try {
          [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($settingsPath))
          $prefs | ConvertTo-Json | Set-Content -LiteralPath $settingsPath -Encoding UTF8
        } catch { Write-Log ('save settings: ' + $_.Exception.Message) }
      })
      [void]$section.Items.Add($choice)
    }
    [void]$menu.Items.Add($section)
  }
  $card.ContextMenu = $menu

  $script:dwmRoundOk = $false

  function Set-RoundRegion {
    try {
      $hwnd = [System.Windows.Interop.WindowInteropHelper]::new($window).Handle
      if ($hwnd -eq [IntPtr]::Zero) { return }
      $dpi = [System.Windows.Media.VisualTreeHelper]::GetDpi($window)
      $w = [int]($window.ActualWidth * $dpi.DpiScaleX)
      $h = [int]($window.ActualHeight * $dpi.DpiScaleY)
      if ($w -le 0 -or $h -le 0) { return }
      $r = [int](12 * $dpi.DpiScaleX)
      $rgn = [DshDwm]::CreateRoundRectRgn(0, 0, $w + 1, $h + 1, $r * 2, $r * 2)
      [void][DshDwm]::SetWindowRgn($hwnd, $rgn, $true)
    } catch { Write-Log ('round region: ' + $_.Exception.Message) }
  }

  # 窗口句柄创建后立刻向 DWM 要圆角（Win11）。之后每次改大小、换主题，DWM 自己会重画圆角。
  $window.Add_SourceInitialized({
    try {
      $hwnd = [System.Windows.Interop.WindowInteropHelper]::new($window).Handle
      if ($hwnd -ne [IntPtr]::Zero) {
        $pref = 2
        $hr = [DshDwm]::DwmSetWindowAttribute($hwnd, 33, [ref]$pref, 4)
        $script:dwmRoundOk = ($hr -eq 0)
        # 关掉 Win11 自己画在窗口四周的那条 1px 系统边框（高 DPI 缩放下它会变成断续白点/虚线）。
        # DWMWA_BORDER_COLOR(34) = DWMWA_COLOR_NONE (0xFFFFFFFE)，即 -2。
        $none = -2
        $hr2 = [DshDwm]::DwmSetWindowAttribute($hwnd, 34, [ref]$none, 4)
        Write-Log ('dwm round hr=' + $hr + ' border hr=' + $hr2)
      }
    } catch { Write-Log ('dwm round: ' + $_.Exception.Message) }
  })

  $window.Add_SizeChanged({
    if (-not $script:dwmRoundOk) { Set-RoundRegion }
  })

  function Add-Row($element) {
    $body.Children.Add($element) | Out-Null
  }

  function Apply-Theme([string]$scheme) {
    if ($scheme -ne 'light') { $scheme = 'dark' }
    if ($scheme -eq $script:scheme) { return $false }
    $script:scheme = $scheme
    $script:c = $script:THEMES[$scheme]
    $card.Background = C 'bg'
    $card.BorderBrush = C 'border'
    $window.Background = C 'bg'
    return $true
  }

  function Render-Header([string]$title, [string]$glyph, [string]$fg, [string]$tint) {
    $row = New-Object System.Windows.Controls.StackPanel
    $row.Orientation = [System.Windows.Controls.Orientation]::Horizontal
    $row.Margin = [System.Windows.Thickness]::new(0, 0, 0, 8)
    $badge = New-Object System.Windows.Controls.Border
    $badge.Width = 16; $badge.Height = 16
    $badge.CornerRadius = [System.Windows.CornerRadius]::new(5)
    $badge.Background = Brush $tint
    $glyphBlock = Label $glyph 10 $fg
    $glyphBlock.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Center
    $glyphBlock.VerticalAlignment = [System.Windows.VerticalAlignment]::Center
    $glyphBlock.FontWeight = [System.Windows.FontWeights]::Bold
    $badge.Child = $glyphBlock
    $badge.VerticalAlignment = [System.Windows.VerticalAlignment]::Center
    $row.Children.Add($badge) | Out-Null
    $titleBlock = Label $title 13.2 (Hex 'fg')
    $titleBlock.FontWeight = [System.Windows.FontWeights]::SemiBold
    $titleBlock.Margin = [System.Windows.Thickness]::new(8, 0, 0, 0)
    $titleBlock.VerticalAlignment = [System.Windows.VerticalAlignment]::Center
    $row.Children.Add($titleBlock) | Out-Null
    $header = New-Object System.Windows.Controls.DockPanel
    $settings = FlatButton '设置' '#00000000' (Hex 'fg2') (Hex 'border')
    $settings.Add_Click({
      param($sender, $event)
      $menu.PlacementTarget = $sender
      $menu.Placement = 'Bottom'
      $menu.IsOpen = $true
    })
    [System.Windows.Controls.DockPanel]::SetDock($settings, 'Right')
    [void]$header.Children.Add($settings)
    [void]$header.Children.Add($row)
    Add-Row $header
  }

  function Render-Approval($item) {
    Render-Header '需要你的批准' '!' (Hex 'warn') (Hex 'warnTint')
    $tool = [string]$item.toolName
    if ($tool -ne '') {
      $chip = Label $tool 11.5 (Hex 'fg2')
      $chip.Margin = [System.Windows.Thickness]::new(0, 0, 0, 6)
      Add-Row $chip
    }
    $reason = [string]$item.reason
    if ($reason -ne '') {
      $reasonBlock = Label $reason 12.5 (Hex 'fg2')
      $reasonBlock.Margin = [System.Windows.Thickness]::new(0, 0, 0, 12)
      Add-Row $reasonBlock
    }
    $row = New-Object System.Windows.Controls.StackPanel
    $row.Orientation = [System.Windows.Controls.Orientation]::Horizontal
    $row.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Right

    $reject = FlatButton '拒绝' '#00000000' (Hex 'fg2') (Hex 'border')
    $reject.Tag = [pscustomobject]@{ kind = 'approval'; key = [string]$item.key; outcome = 'rejected' }
    $reject.Add_Click({
      param($sender, $event)
      try { Submit-Answer $sender.Tag } catch { Write-Log ('reject click: ' + $_.Exception.Message) }
    })
    $row.Children.Add($reject) | Out-Null

    $allow = FlatButton '允许执行' (Hex 'btnBg') (Hex 'btnFg')
    $allow.Margin = [System.Windows.Thickness]::new(6, 0, 0, 0)
    $allow.Tag = [pscustomobject]@{ kind = 'approval'; key = [string]$item.key; outcome = 'allowed-once' }
    $allow.Add_Click({
      param($sender, $event)
      try { Submit-Answer $sender.Tag } catch { Write-Log ('allow click: ' + $_.Exception.Message) }
    })
    $row.Children.Add($allow) | Out-Null
    Add-Row $row
  }

  function Render-Question($item) {
    Render-Header '需要你的选择' '?' (Hex 'accent') (Hex 'askTint')
    $questions = @()
    if ($null -ne $item.questions) { $questions = @($item.questions) }
    if ($questions.Count -eq 0) { return }
    $first = $questions[0]
    $options = @()
    if ($null -ne $first.options) { $options = @($first.options) }
    $single = ($questions.Count -eq 1) -and ($first.multiSelect -ne $true)

    if ($first.header) {
      $h = Label ([string]$first.header) 11.5 (Hex 'fg2')
      $h.Margin = [System.Windows.Thickness]::new(0, 0, 0, 2)
      Add-Row $h
    }
    $questionBlock = Label ([string]$first.question) 12.5 (Hex 'fg')
    $questionBlock.Margin = [System.Windows.Thickness]::new(0, 0, 0, 10)
    Add-Row $questionBlock

    if ($single -and $options.Count -gt 0) {
      foreach ($option in $options) {
        $label = [string]$option.label
        $text = $label -replace '\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$', ''
        $desc = ''
        if ($option.description) { $desc = [string]$option.description }

        $content = New-Object System.Windows.Controls.StackPanel
        $t1 = Label $text 12.5 (Hex 'fg')
        $content.Children.Add($t1) | Out-Null
        if ($desc -ne '') {
          $t2 = Label $desc 11.5 (Hex 'fg2')
          $t2.Margin = [System.Windows.Thickness]::new(0, 1, 0, 0)
          $content.Children.Add($t2) | Out-Null
        }

        $btn = New-Object System.Windows.Controls.Button
        $btn.Content = $content
        $btn.HorizontalContentAlignment = [System.Windows.HorizontalAlignment]::Left
        $btn.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Stretch
        $btn.Background = C 'bg'
        $btn.BorderBrush = C 'border'
        $btn.BorderThickness = [System.Windows.Thickness]::new(1)
        $btn.Padding = [System.Windows.Thickness]::new(10, 7, 10, 7)
        $btn.Margin = [System.Windows.Thickness]::new(0, 0, 0, 5)
        $btn.Cursor = [System.Windows.Input.Cursors]::Hand
        $btn.Template = $script:BtnTemplate
        $btn.Tag = [pscustomobject]@{ kind = 'question'; key = [string]$item.key; qid = [string]$first.id; label = $label }
        $btn.Add_Click({
          param($sender, $event)
          try {
            $info = $sender.Tag
            $payload = [pscustomobject]@{
              key = $info.key
              kind = 'question'
              answers = @([pscustomobject]@{ id = $info.qid; selected = @($info.label) })
            }
            Submit-Answer $payload
          } catch { Write-Log ('option click: ' + $_.Exception.Message) }
        })
        Add-Row $btn
      }
    } else {
      $note = Label '这道题（多选或一次多题）请回到 DSH 窗口里回答。' 12 (Hex 'fg2')
      $note.Margin = [System.Windows.Thickness]::new(0, 0, 0, 10)
      Add-Row $note
    }

    $row = New-Object System.Windows.Controls.StackPanel
    $row.Orientation = [System.Windows.Controls.Orientation]::Horizontal
    $row.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Right
    $later = FlatButton '稍后' '#00000000' (Hex 'fg2') (Hex 'border')
    $later.Tag = [string]$item.key
    $later.Add_Click({
      param($sender, $event)
      $script:dismissed = [string]$sender.Tag
      $script:lastSig = ''
      try { $window.Hide() } catch {}
    })
    $row.Children.Add($later) | Out-Null
    Add-Row $row
  }

  function Render-Item($item) {
    $scroll.ScrollToTop()
    $body.Children.Clear()
    if ([string]$item.kind -eq 'approval') { Render-Approval $item } else { Render-Question $item }
    $window.UpdateLayout()
  }

  $script:lastSig = ''
  $script:dismissed = ''
  $script:failCount = 0
  $script:ticks = 0
  $script:announced = @{}

  function Update-FromServer {
    $script:ticks = $script:ticks + 1
    if ($script:ticks -le 2) { Write-Log ('tick ' + $script:ticks) }
    try {
      $s = Get-Json '/state'
      $script:failCount = 0
      if ($script:ticks -le 2) { Write-Log ('state ok, seq=' + [string]$s.seq + ' items=' + @($s.items).Count) }
    } catch {
      $script:failCount = $script:failCount + 1
      if ($script:failCount -eq 1) { Write-Log ('state poll failed: ' + $_.Exception.Message) }
      if ($script:failCount -ge 80) {
        Write-Log 'bridge gone; exiting'
        try { $window.Close() } catch {}
        try { [System.Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown() } catch {}
      }
      return
    }

    $items = @()
    if ($null -ne $s -and $null -ne $s.items) { $items = @($s.items) }
    $themeChanged = $false
    if ($null -ne $s -and $null -ne $s.theme -and $null -ne $s.theme.scheme) {
      try { $themeChanged = Apply-Theme ([string]$s.theme.scheme) } catch { Write-Log ('theme: ' + $_.Exception.Message) }
    }
    $item = $null
    foreach ($key in @($script:announced.Keys)) {
      if ($key -notin $items.key) { $script:announced.Remove($key) }
    }
    foreach ($key in @($script:submissions.Keys)) {
      $entry = $script:submissions[$key]
      if ($entry.task.IsFaulted) { Write-Log $entry.task.Exception.Message }
      if ($entry.task.IsFaulted -or $entry.task.IsCanceled -or
          [DateTime]::UtcNow -ge $entry.until -or $key -notin $items.key) {
        $entry.client.Dispose()
        $script:submissions.Remove($key)
      }
    }
    foreach ($it in $items) {
      if ($null -eq $it) { continue }
      if ($script:submissions.ContainsKey([string]$it.key)) { continue }
      if ([string]$it.key -ne $script:dismissed) { $item = $it; break }
    }
    $sig = 'none'
    if ($null -ne $item) { $sig = [string]$item.key + '|' + [string]$item.kind }
    if ($themeChanged) { $script:lastSig = '' }
    if ($sig -eq $script:lastSig) { return }
    $script:lastSig = $sig
    if ($script:ticks -le 2) { Write-Log ('render path sig=' + $sig) }

    try {
      if ($null -eq $item) {
        $window.Hide()
        return
      }
      Render-Item $item
      if ($script:ticks -le 2) { Write-Log 'render-item done' }
      $window.Show()
      if ($item.kind -eq 'approval' -and !$script:announced.ContainsKey($item.key)) {
        $script:announced[$item.key] = $true
        if ($prefs['审批提示音'] -eq '开启') {
          try { [System.Media.SystemSounds]::Exclamation.Play() }
          catch { Write-Log ('sound: ' + $_.Exception.Message) }
        }
      }
      if ($script:ticks -le 2) { Write-Log ('show done visibility=' + [string]$window.Visibility + ' actualWidth=' + [string]$window.ActualWidth) }
      $window.UpdateLayout()
      Position-Window
      if ($script:ticks -le 2) { Write-Log ('after layout: ' + [string]$window.ActualWidth + 'x' + [string]$window.ActualHeight + ' at ' + [string]$window.Left + ',' + [string]$window.Top) }
    } catch {
      Write-Log ('render: ' + $_.Exception.Message + ' ' + $_.ScriptStackTrace)
    }
  }

  $timer = New-Object System.Windows.Threading.DispatcherTimer
  $timer.Interval = [TimeSpan]::FromMilliseconds(500)
  $timer.Add_Tick({ Update-FromServer })
  $timer.Start()

  Write-Log ('overlay started, port=' + $Port)
  [System.Windows.Threading.Dispatcher]::Run()
  Write-Log 'overlay loop ended'
  exit 0
}
catch {
  Write-Log ('fatal: ' + $_.Exception.Message + ' ' + $_.ScriptStackTrace)
  exit 1
}
