import {useEffect,useRef} from 'react'
import type {RefObject} from 'react'
import type {StudioState} from '../components/lesson'
import {classroomController} from './classroom.js'

export function useClassroom(root:RefObject<HTMLElement|null>, projector:boolean, update:(value:StudioState)=>void) {
  const actions = useRef<ReturnType<typeof classroomController>|null>(null)
  useEffect(()=>{
    if(!root.current) return
    const controller = classroomController(root.current,projector,update)
    actions.current = controller
    return ()=>{
      controller.dispose()
      actions.current = null
    }
  },[root,projector,update])
  return actions
}
