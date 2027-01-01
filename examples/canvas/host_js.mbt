///|
/// Only FixedArray has the JavaScript array ABI. Copy the live commands
/// before the next frame clears the shared DrawList.
#cfg(target="js")
fn host_commands(list : @draw.DrawList) -> FixedArray[@draw.DrawCmd] {
  FixedArray::from_array(list.commands()[:])
}

///|
/// Register the existing browser API at startup so the build scripts do not
/// need to locate compiler-generated names or run placeholder frames.
#cfg(target="js")
extern "js" fn install_canvas_host(
  benchmark : (
    Double,
    Double,
    Bool,
    Double,
    Double,
    Double,
    Int32,
    Double,
    Double,
    String,
    FixedArray[String],
    FixedArray[String],
    Int32,
  ) -> FrameOutput,
  gallery : (
    String,
    Double,
    Double,
    Bool,
    Double,
    Double,
    Double,
    String,
    FixedArray[String],
    FixedArray[String],
    Int32,
    Bool,
  ) -> @draw.DrawList,
  studio : (
    Double,
    Double,
    Double,
    Double,
    Bool,
    Double,
    String,
    FixedArray[String],
    FixedArray[String],
    Int32,
    Bool,
  ) -> @draw.DrawList,
  mines : (
    Double,
    Double,
    Bool,
    Bool,
    Double,
    Double,
    Double,
    Int32,
    Double,
    Double,
  ) -> MinesFrame,
  commands : (@draw.DrawList) -> FixedArray[@draw.DrawCmd],
  gallery_status : () -> String,
  gallery_cursor : () -> String,
  studio_cursor : () -> String,
) -> Unit =
  #| (benchmark, gallery, studio, mines, commands, status, galleryCursor, studioCursor) => {
  #|   const drawList = list => ({ commands: commands(list) });
  #|   const frame = result => ({ ...result, draw_list: drawList(result.draw_list) });
  #|   globalThis.moon_step = (...args) => frame(benchmark(...args));
  #|   globalThis.moon_gallery_step = (...args) => drawList(gallery(...args));
  #|   globalThis.moon_studio_step = (...args) => drawList(studio(...args));
  #|   globalThis.moon_mines_step = (...args) => frame(mines(...args));
  #|   globalThis.moon_gallery_status = status;
  #|   globalThis.moon_gallery_cursor = galleryCursor;
  #|   globalThis.moon_studio_cursor = studioCursor;
  #| }

///|
#cfg(target="js")
fn main {
  install_canvas_host(
    fn(x, y, down, dx, dy, zoom, mode, w, h, text, pressed, released, mods) {
      step(
        x,
        y,
        down,
        dx,
        dy,
        zoom,
        mode,
        w,
        h,
        text,
        Array::from_fixed_array(pressed),
        Array::from_fixed_array(released),
        mods,
      )
    },
    fn(id, x, y, down, scroll, w, h, text, pressed, released, mods, secondary) {
      gallery_step(
        id,
        x,
        y,
        down,
        scroll,
        w,
        h,
        text,
        Array::from_fixed_array(pressed),
        Array::from_fixed_array(released),
        mods,
        mouse_secondary_down=secondary,
      )
    },
    fn(w, h, x, y, down, scroll, text, pressed, released, mods, secondary) {
      studio_step(
        w,
        h,
        x,
        y,
        down,
        scroll,
        text,
        Array::from_fixed_array(pressed),
        Array::from_fixed_array(released),
        mods,
        mouse_secondary_down=secondary,
      )
    },
    mines_step,
    host_commands,
    get_gallery_status,
    get_gallery_cursor,
    get_studio_cursor,
  )
}
