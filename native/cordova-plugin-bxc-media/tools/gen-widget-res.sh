#!/usr/bin/env bash
# Generates the RemoteViews layouts and appwidget-provider XML of the six BXC widgets.
# BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/res/layout" "$ROOT/res/xml" "$ROOT/res/values"
cd "$ROOT/res/layout"
A='xmlns:android="http://schemas.android.com/apk/res/android"'
BTN() { # id drawable size bg
echo "<ImageButton android:id=\"@+id/$1\" android:layout_width=\"$3\" android:layout_height=\"$3\" android:layout_marginStart=\"6dp\" android:background=\"@drawable/$4\" android:src=\"@drawable/$2\" android:scaleType=\"centerInside\" android:padding=\"8dp\" android:contentDescription=\"$1\"/>"
}
TXT() { # id size color extra
echo "<TextView android:id=\"@+id/$1\" android:layout_width=\"match_parent\" android:layout_height=\"wrap_content\" android:fontFamily=\"monospace\" android:textSize=\"$2\" android:textColor=\"$3\" android:singleLine=\"true\" android:ellipsize=\"end\" $4/>"
}
PROG='<ProgressBar android:id="@+id/bxc_w_progress" style="@android:style/Widget.ProgressBar.Horizontal" android:layout_width="match_parent" android:layout_height="2dp" android:max="1000" android:progressDrawable="@drawable/bxc_progress"/>'

cat > bxc_widget_compact.xml <<EOF
<LinearLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="horizontal" android:gravity="center_vertical" android:padding="8dp" android:background="@drawable/bxc_widget_bg">
  <ImageView android:id="@+id/bxc_w_art" android:layout_width="44dp" android:layout_height="44dp" android:scaleType="centerCrop" android:background="@drawable/bxc_art_frame" android:padding="1dp" android:src="@drawable/bxc_art_placeholder" android:contentDescription="artwork"/>
  <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical" android:layout_marginStart="10dp">
    $(TXT bxc_w_title 13sp '#FFFFFFFF')
    $(TXT bxc_w_artist 11sp '#99FFFFFF')
  </LinearLayout>
  $(BTN bxc_w_prev bxc_ic_prev 36dp bxc_btn_bg)
  $(BTN bxc_w_play bxc_ic_play 40dp bxc_btn_main_bg)
  $(BTN bxc_w_next bxc_ic_next 36dp bxc_btn_bg)
</LinearLayout>
EOF

cat > bxc_widget_standard.xml <<EOF
<LinearLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="vertical" android:padding="10dp" android:background="@drawable/bxc_widget_bg">
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical">
    <TextView android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="10sp" android:textColor="#CCFFFFFF" android:text="[ BXC-MediaPlayer ]" android:singleLine="true"/>
    <TextView android:id="@+id/bxc_w_status" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="10sp" android:textColor="#CCFFFFFF" android:letterSpacing="0.1"/>
  </LinearLayout>
  <LinearLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:orientation="horizontal" android:gravity="center_vertical" android:layout_marginTop="6dp">
    <ImageView android:id="@+id/bxc_w_art" android:layout_width="64dp" android:layout_height="64dp" android:scaleType="centerCrop" android:background="@drawable/bxc_art_frame" android:padding="1dp" android:src="@drawable/bxc_art_placeholder" android:contentDescription="artwork"/>
    <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical" android:layout_marginStart="12dp">
      $(TXT bxc_w_title 16sp '#FFFFFFFF')
      $(TXT bxc_w_artist 12sp '#99FFFFFF')
      $(TXT bxc_w_time 10sp '#80FFFFFF' 'android:layout_marginTop="4dp"')
    </LinearLayout>
  </LinearLayout>
  $PROG
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center" android:layout_marginTop="8dp">
    $(BTN bxc_w_prev bxc_ic_prev 40dp bxc_btn_bg)
    $(BTN bxc_w_play bxc_ic_play 48dp bxc_btn_main_bg)
    $(BTN bxc_w_next bxc_ic_next 40dp bxc_btn_bg)
  </LinearLayout>
</LinearLayout>
EOF

cat > bxc_widget_extended.xml <<EOF
<LinearLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="vertical" android:padding="12dp" android:background="@drawable/bxc_widget_bg">
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical">
    <TextView android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="11sp" android:textColor="#FFFFFFFF" android:text="[  BXC-MediaPlayer"/>
    <ImageView android:id="@+id/bxc_w_eq" android:layout_width="0dp" android:layout_weight="1" android:layout_height="14dp" android:src="@drawable/bxc_eq_bars" android:scaleType="fitCenter" android:contentDescription="eq"/>
    <TextView android:id="@+id/bxc_w_status" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="11sp" android:textColor="#FFFFFFFF" android:letterSpacing="0.12"/>
  </LinearLayout>
  <LinearLayout android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:orientation="horizontal" android:layout_marginTop="10dp">
    <ImageView android:id="@+id/bxc_w_art" android:layout_width="96dp" android:layout_height="96dp" android:scaleType="centerCrop" android:background="@drawable/bxc_art_frame" android:padding="1dp" android:src="@drawable/bxc_art_placeholder" android:contentDescription="artwork"/>
    <LinearLayout android:layout_width="0dp" android:layout_weight="1" android:layout_height="match_parent" android:orientation="vertical" android:layout_marginStart="14dp">
      <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="vertical">
        $(TXT bxc_w_title 18sp '#FFFFFFFF')
        $(TXT bxc_w_artist 13sp '#A6FFFFFF')
        $(TXT bxc_w_album 11sp '#80FFFFFF')
      </LinearLayout>
      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical" android:layout_marginTop="8dp">
        <TextView android:id="@+id/bxc_w_pos" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="10sp" android:textColor="#CCFFFFFF"/>
        <ProgressBar android:id="@+id/bxc_w_progress" style="@android:style/Widget.ProgressBar.Horizontal" android:layout_width="0dp" android:layout_weight="1" android:layout_height="2dp" android:layout_marginStart="8dp" android:layout_marginEnd="8dp" android:max="1000" android:progressDrawable="@drawable/bxc_progress"/>
        <TextView android:id="@+id/bxc_w_dur" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="10sp" android:textColor="#CCFFFFFF"/>
      </LinearLayout>
      <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center" android:layout_marginTop="8dp">
        $(BTN bxc_w_prev bxc_ic_prev 40dp bxc_btn_bg)
        $(BTN bxc_w_play bxc_ic_play 48dp bxc_btn_main_bg)
        $(BTN bxc_w_next bxc_ic_next 40dp bxc_btn_bg)
      </LinearLayout>
    </LinearLayout>
  </LinearLayout>
  <TextView android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="6dp" android:fontFamily="monospace" android:textSize="9sp" android:textColor="#80FFFFFF" android:text="■ BXC-MediaPlayer   ─────────────  ////  ■" android:singleLine="true"/>
</LinearLayout>
EOF

cat > bxc_widget_artwork.xml <<EOF
<FrameLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent" android:background="@drawable/bxc_widget_bg" android:padding="1dp">
  <ImageView android:id="@+id/bxc_w_art" android:layout_width="match_parent" android:layout_height="match_parent" android:scaleType="centerCrop" android:src="@drawable/bxc_art_placeholder" android:contentDescription="artwork"/>
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_gravity="bottom" android:orientation="horizontal" android:gravity="center_vertical" android:background="#B3000000" android:padding="8dp">
    <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical">
      $(TXT bxc_w_title 13sp '#FFFFFFFF')
      $(TXT bxc_w_artist 10sp '#99FFFFFF')
    </LinearLayout>
    $(BTN bxc_w_play bxc_ic_play 40dp bxc_btn_main_bg)
  </LinearLayout>
</FrameLayout>
EOF

cat > bxc_widget_minimal.xml <<EOF
<LinearLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="horizontal" android:gravity="center_vertical" android:paddingStart="14dp" android:paddingEnd="6dp" android:background="@drawable/bxc_widget_bg">
  <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:orientation="vertical">
    $(TXT bxc_w_title 14sp '#FFFFFFFF')
    $(TXT bxc_w_status 9sp '#80FFFFFF' 'android:letterSpacing="0.15"')
  </LinearLayout>
  $(BTN bxc_w_play bxc_ic_play 40dp bxc_btn_bg)
  $(BTN bxc_w_next bxc_ic_next 40dp bxc_btn_bg)
</LinearLayout>
EOF

cat > bxc_widget_hud.xml <<EOF
<LinearLayout $A android:id="@+id/bxc_w_root" android:layout_width="match_parent" android:layout_height="match_parent"
  android:orientation="vertical" android:padding="12dp" android:background="@drawable/bxc_widget_bg">
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal">
    <TextView android:layout_width="0dp" android:layout_weight="1" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="9sp" android:textColor="#80FFFFFF" android:letterSpacing="0.2" android:text="// BXC.HUD  SYS.AUDIO"/>
    <TextView android:id="@+id/bxc_w_time" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="9sp" android:textColor="#CCFFFFFF"/>
  </LinearLayout>
  <LinearLayout android:id="@+id/bxc_w_info" android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1" android:orientation="vertical" android:gravity="center_vertical">
    <TextView android:id="@+id/bxc_w_status" android:layout_width="wrap_content" android:layout_height="wrap_content" android:fontFamily="monospace" android:textSize="9sp" android:textColor="#FFFFFFFF" android:letterSpacing="0.2"/>
    $(TXT bxc_w_title 20sp '#FFFFFFFF')
    $(TXT bxc_w_artist 12sp '#99FFFFFF')
  </LinearLayout>
  $PROG
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal" android:gravity="center_vertical" android:layout_marginTop="8dp">
    <ImageView android:id="@+id/bxc_w_eq" android:layout_width="0dp" android:layout_weight="1" android:layout_height="16dp" android:src="@drawable/bxc_eq_bars" android:scaleType="fitStart" android:contentDescription="eq"/>
    $(BTN bxc_w_prev bxc_ic_prev 38dp bxc_btn_bg)
    $(BTN bxc_w_play bxc_ic_play 44dp bxc_btn_main_bg)
    $(BTN bxc_w_next bxc_ic_next 38dp bxc_btn_bg)
  </LinearLayout>
</LinearLayout>
EOF

cd ../xml
info() { # name minW minH cw ch
cat > bxc_widget_$1_info.xml <<EOF
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="$2" android:minHeight="$3" android:targetCellWidth="$4" android:targetCellHeight="$5"
  android:minResizeWidth="110dp" android:minResizeHeight="40dp"
  android:updatePeriodMillis="0" android:initialLayout="@layout/bxc_widget_$1" android:previewLayout="@layout/bxc_widget_$1"
  android:previewImage="@mipmap/ic_launcher" android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen" android:description="@string/bxc_widget_$1_desc"/>
EOF
}
info compact 250dp 40dp 4 1
info standard 250dp 110dp 4 2
info extended 250dp 180dp 4 3
info artwork 110dp 110dp 2 2
info minimal 180dp 40dp 3 1
info hud 250dp 110dp 4 2
cat > bxc_file_paths.xml <<EOF
<paths xmlns:android="http://schemas.android.com/apk/res/android">
  <external-files-path name="updates" path="Download/"/>
</paths>
EOF
cd ../values
cat > bxc_strings.xml <<EOF
<resources>
  <string name="bxc_widget_compact_desc">BXC Compact · controles en una línea</string>
  <string name="bxc_widget_standard_desc">BXC Standard · artwork, progreso y controles</string>
  <string name="bxc_widget_extended_desc">BXC Extended · consola completa</string>
  <string name="bxc_widget_artwork_desc">BXC Artwork · portada a pantalla completa</string>
  <string name="bxc_widget_minimal_desc">BXC Minimal · solo texto</string>
  <string name="bxc_widget_hud_desc">BXC HUD · estilo terminal</string>
  <string name="bxc_widget_compact_label">BXC Compact</string>
  <string name="bxc_widget_standard_label">BXC Standard</string>
  <string name="bxc_widget_extended_label">BXC Extended</string>
  <string name="bxc_widget_artwork_label">BXC Artwork</string>
  <string name="bxc_widget_minimal_label">BXC Minimal</string>
  <string name="bxc_widget_hud_label">BXC HUD</string>
  <string name="bxc_perm_control_desc">Permite a otra app controlar la reproducción de BXC-MediaPlayer y leer qué suena.</string>
</resources>
EOF
echo done
